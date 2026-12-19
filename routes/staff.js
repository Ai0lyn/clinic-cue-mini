const express = require("express");
const db = require("../db");
const { requireRole } = require("../middleware/auth");
const crypto = require("crypto");
const q = require("../lib/queue");
const { fmtTime } = require("../lib/clock");
const router = express.Router();

router.use(requireRole("staff"));

router.get("/", (req, res) => {
  // ?range=today shows only today; the default shows the whole booking week (today up to the booking limit).
  const range = req.query.range === "today" ? "today" : "week";
  const from = q.today();
  const to = range === "today" ? from : q.maxDate();
  const list = db.prepare(
    `SELECT a.*, u.name, u.patient_id FROM appointments a
     JOIN users u ON u.id = a.user_id
     WHERE a.slot_date >= ? AND a.slot_date <= ? AND a.status != 'cancelled'
     ORDER BY a.slot_date, a.slot_time, a.id`
  ).all(from, to);
  const serving = list.find((a) => a.status === "called" && a.slot_date === from) || null;

  // Dashboard summary for today
  const stats = { total: list.length, booked: 0, checked_in: 0, called: 0, done: 0, absent: 0 };
  list.forEach((a) => { stats[a.status]++; });
  const finished = stats.done + stats.absent;
  stats.attendance = finished ? Math.round((stats.done / finished) * 100) : null;

  // Last 7 days of bookings (report)
  const history = db.prepare(
    `SELECT slot_date, COUNT(*) AS total,
            SUM(status = 'done') AS done, SUM(status = 'absent') AS absent, SUM(status = 'cancelled') AS cancelled
     FROM appointments WHERE slot_date >= date(?, '-6 days') AND slot_date <= ?
     GROUP BY slot_date ORDER BY slot_date DESC`
  ).all(q.today(), q.today());

  res.render("staff", { title: "Staff Queue", list, serving, stats, history, range, from, to });
});

// QR scan target: the patient's QR encodes this URL. Staff must be logged in.
router.get("/checkin/:token", (req, res) => {
  const a = db.prepare(
    `SELECT a.*, u.name FROM appointments a JOIN users u ON u.id = a.user_id WHERE a.qr_token = ?`
  ).get(req.params.token);

  let flash;
  if (!a) flash = { type: "danger", text: "Invalid QR code." };
  else if (a.slot_date !== q.today()) flash = { type: "danger", text: `${a.name}: this booking is for ${a.slot_date}, not today.` };
  else if (a.status === "checked_in") flash = { type: "info", text: `${a.name} is already checked in.` };
  else if (a.status !== "booked") flash = { type: "warning", text: `${a.name}: booking status is "${a.status}".` };
  else {
    db.prepare("UPDATE appointments SET status = 'checked_in' WHERE id = ?").run(a.id);
    flash = { type: "success", text: `Verified and checked in: ${a.name} (${fmtTime(a.slot_time)}).` };
  }
  req.session.flash = flash;
  res.redirect("/staff");
});

// Manual fallback if scanning is not possible
router.post("/checkin", (req, res) => {
  const input = (req.body.token || "").trim();
  // Short code like K7M-4QX (case and dash do not matter)
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === 6) {
    const a = db.prepare("SELECT qr_token FROM appointments WHERE short_code = ?").get(code);
    if (!a) { req.session.flash = { type: "danger", text: "Invalid check-in code." }; return res.redirect("/staff"); }
    return res.redirect("/staff/checkin/" + a.qr_token);
  }
  // Otherwise treat it as the long QR token or the full link
  res.redirect("/staff/checkin/" + encodeURIComponent(input.replace(/^.*\//, "")));
});

router.post("/call-next", (req, res) => {
  const next = db.prepare(
    `SELECT id FROM appointments WHERE slot_date = ? AND status = 'checked_in'
     ORDER BY slot_time, id LIMIT 1`
  ).get(q.today());
  if (!next) {
    req.session.flash = { type: "warning", text: "No checked-in patients are waiting." };
  } else {
    db.prepare("UPDATE appointments SET status = 'called' WHERE id = ?").run(next.id);
    req.session.flash = { type: "success", text: "Next patient called." };
  }
  res.redirect("/staff");
});

router.post("/:id/status", (req, res) => {
  const status = req.body.status;
  if (!/^\d+$/.test(req.params.id) || !["done", "absent"].includes(status)) {
    req.session.flash = { type: "danger", text: "Invalid request." };
    return res.redirect("/staff");
  }
  const a = db.prepare("SELECT status FROM appointments WHERE id = ?").get(req.params.id);
  if (!a) req.session.flash = { type: "danger", text: "Appointment not found." };
  else if (!["booked", "checked_in", "called"].includes(a.status)) req.session.flash = { type: "warning", text: `That appointment is already "${a.status}".` };
  else {
    db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, req.params.id);
    req.session.flash = { type: "success", text: `Marked as ${status}.` };
  }
  res.redirect("/staff");
});

// ----- Clinic notices: full CRUD (shown on the Home page) -----
function validNotice(body) {
  const title = (body.title || "").trim(), text = (body.body || "").trim(), errors = {};
  if (title.length < 3 || title.length > 80) errors.title = "Title must be 3-80 characters.";
  if (text.length < 5 || text.length > 500) errors.body = "Message must be 5-500 characters.";
  return { title, body: text, errors };
}
function noticePage(res, extra, status) {
  const list = db.prepare("SELECT * FROM notices ORDER BY id DESC").all();            // Read
  res.status(status || 200).render("notices", Object.assign({ title: "Clinic Notices", list, editing: null, errors: {}, form: { title: "", body: "" } }, extra));
}

router.get("/notices", (req, res) => {
  let editing = null, form = { title: "", body: "" };
  if (/^\d+$/.test(req.query.edit || "")) {
    editing = db.prepare("SELECT * FROM notices WHERE id = ?").get(req.query.edit) || null;
    if (editing) form = { title: editing.title, body: editing.body };
  }
  noticePage(res, { editing, form });
});

router.post("/notices", (req, res) => {                                               // Create
  const v = validNotice(req.body);
  if (Object.keys(v.errors).length) return noticePage(res, { errors: v.errors, form: v }, 400);
  db.prepare("INSERT INTO notices (title, body) VALUES (?, ?)").run(v.title, v.body);
  req.session.flash = { type: "success", text: "Notice posted." };
  res.redirect("/staff/notices");
});

router.post("/notices/:id", (req, res) => {                                           // Update
  const existing = /^\d+$/.test(req.params.id) && db.prepare("SELECT * FROM notices WHERE id = ?").get(req.params.id);
  if (!existing) { req.session.flash = { type: "danger", text: "Notice not found." }; return res.redirect("/staff/notices"); }
  const v = validNotice(req.body);
  if (Object.keys(v.errors).length) return noticePage(res, { editing: existing, errors: v.errors, form: v }, 400);
  db.prepare("UPDATE notices SET title = ?, body = ? WHERE id = ?").run(v.title, v.body, existing.id);
  req.session.flash = { type: "success", text: "Notice updated." };
  res.redirect("/staff/notices");
});

router.post("/notices/:id/delete", (req, res) => {                                    // Delete
  const info = /^\d+$/.test(req.params.id) ? db.prepare("DELETE FROM notices WHERE id = ?").run(req.params.id) : { changes: 0 };
  req.session.flash = info.changes ? { type: "success", text: "Notice deleted." } : { type: "danger", text: "Notice not found." };
  res.redirect("/staff/notices");
});

// ----- Patients: Read, Update (name), Delete -----
router.get("/patients", (req, res) => {
  const patients = db.prepare(
    `SELECT u.id, u.patient_id, u.name,
            (SELECT COUNT(*) FROM appointments a WHERE a.user_id = u.id) AS visits
     FROM users u WHERE u.role = 'patient' ORDER BY u.name`
  ).all();
  res.render("patients", { title: "Patients", patients });
});

router.post("/patients/:id", (req, res) => {
  const name = (req.body.name || "").trim();
  const pid = (req.body.patient_id || "").trim();
  let msg = null;
  if (!/^\d+$/.test(req.params.id)) msg = "Invalid patient.";
  else if (!/^[A-Za-z0-9-]{4,20}$/.test(pid)) msg = "Patient ID: 4-20 letters, numbers or dashes.";
  else if (name.length < 2 || name.length > 60) msg = "Name must be 2-60 characters.";
  else if (db.prepare("SELECT 1 FROM users WHERE patient_id = ? AND id != ?").get(pid, req.params.id)) msg = "That Patient ID is already used by someone else.";
  if (msg) { req.session.flash = { type: "danger", text: msg }; return res.redirect("/staff/patients"); }
  const info = db.prepare("UPDATE users SET name = ?, patient_id = ? WHERE id = ? AND role = 'patient'").run(name, pid, req.params.id);
  req.session.flash = info.changes ? { type: "success", text: "Patient updated." } : { type: "danger", text: "Patient not found." };
  res.redirect("/staff/patients");
});

router.post("/patients/:id/delete", (req, res) => {
  const p = /^\d+$/.test(req.params.id) && db.prepare("SELECT * FROM users WHERE id = ? AND role = 'patient'").get(req.params.id);
  if (!p) { req.session.flash = { type: "danger", text: "Patient not found." }; return res.redirect("/staff/patients"); }
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM appointments WHERE user_id = ?").run(p.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(p.id);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  req.session.flash = { type: "success", text: `Deleted ${p.name} and their appointments.` };
  res.redirect("/staff/patients");
});

// ----- Patient records (all appointments): full CRUD for staff -----
const STATUSES = ["booked", "checked_in", "called", "done", "absent", "cancelled"];
function validDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return false;
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(y, m - 1, day);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === day;
}
function recordsPage(res, query, extra, status) {
  const where = [], params = [];
  const search = (query.search || "").trim();
  if (search) { where.push("(u.name LIKE ? OR u.patient_id LIKE ?)"); params.push(`%${search}%`, `%${search}%`); }
  if (STATUSES.includes(query.status)) { where.push("a.status = ?"); params.push(query.status); }
  if (validDate(query.date)) { where.push("a.slot_date = ?"); params.push(query.date); }
  const list = db.prepare(                                                           // Read
    `SELECT a.*, u.name, u.patient_id FROM appointments a JOIN users u ON u.id = a.user_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY a.slot_date DESC, a.slot_time DESC, a.id DESC LIMIT 200`
  ).all(...params);
  const patients = db.prepare("SELECT id, patient_id, name FROM users WHERE role = 'patient' ORDER BY name").all();
  res.status(status || 200).render("staff-records", Object.assign({
    title: "Patient Records", list, patients, slots: q.SLOTS, statuses: STATUSES,
    filters: { search, status: query.status || "", date: query.date || "" },
    editing: null, errors: {}, form: { user_id: "", slot_date: q.today(), slot_time: q.SLOTS[0], status: "booked" }
  }, extra));
}
function checkRecord(body, editingId) {
  const f = { user_id: String(body.user_id || ""), slot_date: body.slot_date || "", slot_time: body.slot_time || "", status: body.status || "" };
  const errors = {};
  if (!/^\d+$/.test(f.user_id) || !db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'patient'").get(f.user_id)) errors.user_id = "Choose a patient.";
  if (!validDate(f.slot_date)) errors.slot_date = "Enter a valid date.";
  if (!q.SLOTS.includes(f.slot_time)) errors.slot_time = "Choose a time slot.";
  if (!STATUSES.includes(f.status)) errors.status = "Choose a status.";
  if (!Object.keys(errors).length) {
    const dup = db.prepare("SELECT 1 FROM appointments WHERE user_id = ? AND slot_date = ? AND slot_time = ? AND status != 'cancelled' AND id != ?")
      .get(f.user_id, f.slot_date, f.slot_time, editingId || 0);
    if (dup) errors.slot_time = "This patient already has a record at that date and time.";
  }
  return { f, errors };
}

router.get("/records", (req, res) => {
  let editing = null, form;
  if (/^\d+$/.test(req.query.edit || "")) {
    editing = db.prepare("SELECT * FROM appointments WHERE id = ?").get(req.query.edit) || null;
    if (editing) form = { user_id: String(editing.user_id), slot_date: editing.slot_date, slot_time: editing.slot_time, status: editing.status };
  }
  recordsPage(res, req.query, editing ? { editing, form } : {});
});

router.post("/records", (req, res) => {                                              // Create
  const { f, errors } = checkRecord(req.body);
  if (Object.keys(errors).length) return recordsPage(res, {}, { errors, form: f }, 400);
  db.prepare("INSERT INTO appointments (user_id, slot_date, slot_time, status, qr_token, short_code) VALUES (?, ?, ?, ?, ?, ?)")
    .run(f.user_id, f.slot_date, f.slot_time, f.status, crypto.randomBytes(16).toString("hex"), db.newShortCode());
  req.session.flash = { type: "success", text: "Record added." };
  res.redirect("/staff/records");
});

router.post("/records/:id", (req, res) => {                                          // Update
  const existing = /^\d+$/.test(req.params.id) && db.prepare("SELECT * FROM appointments WHERE id = ?").get(req.params.id);
  if (!existing) { req.session.flash = { type: "danger", text: "Record not found." }; return res.redirect("/staff/records"); }
  const { f, errors } = checkRecord(req.body, existing.id);
  if (Object.keys(errors).length) return recordsPage(res, {}, { editing: existing, errors, form: f }, 400);
  db.prepare("UPDATE appointments SET user_id = ?, slot_date = ?, slot_time = ?, status = ? WHERE id = ?")
    .run(f.user_id, f.slot_date, f.slot_time, f.status, existing.id);
  req.session.flash = { type: "success", text: "Record updated." };
  res.redirect("/staff/records");
});

router.post("/records/:id/delete", (req, res) => {                                   // Delete
  const info = /^\d+$/.test(req.params.id) ? db.prepare("DELETE FROM appointments WHERE id = ?").run(req.params.id) : { changes: 0 };
  req.session.flash = info.changes ? { type: "success", text: "Record deleted." } : { type: "danger", text: "Record not found." };
  res.redirect("/staff/records");
});

// ----- Reports: percentages and graphs for a month and a year -----
function summarize(rows) {
  const t = { total: 0, done: 0, absent: 0, cancelled: 0, pending: 0, patients: 0 };
  rows.forEach((r) => {
    const key = ["done", "absent", "cancelled"].includes(r.status) ? r.status : "pending";
    t[key] += r.c; t.total += r.c;
  });
  const pct = (n) => (t.total ? Math.round((n / t.total) * 1000) / 10 : 0);
  t.pct = { done: pct(t.done), absent: pct(t.absent), cancelled: pct(t.cancelled), pending: pct(t.pending) };
  t.attendance = t.done + t.absent ? Math.round((t.done / (t.done + t.absent)) * 1000) / 10 : null;
  return t;
}
router.get("/reports", (req, res) => {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || "") ? req.query.month : q.today().slice(0, 7);
  const year = /^\d{4}$/.test(req.query.year || "") ? req.query.year : q.today().slice(0, 4);
  const byStatus = (prefix) => db.prepare("SELECT status, COUNT(*) AS c FROM appointments WHERE slot_date LIKE ? GROUP BY status").all(prefix + "-%");
  const distinct = (prefix) => db.prepare("SELECT COUNT(DISTINCT user_id) AS c FROM appointments WHERE slot_date LIKE ?").get(prefix + "-%").c;

  const monthStats = summarize(byStatus(month)); monthStats.patients = distinct(month);
  const yearStats = summarize(byStatus(year)); yearStats.patients = distinct(year);

  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const months = names.map((n, i) => {
    const m = summarize(byStatus(`${year}-${String(i + 1).padStart(2, "0")}`));
    m.label = n; return m;
  });
  const maxMonth = Math.max(1, ...months.map((m) => m.total));
  res.render("reports", { title: "Reports", month, year, monthStats, yearStats, months, maxMonth });
});

module.exports = router;
