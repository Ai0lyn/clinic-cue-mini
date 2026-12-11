const express = require("express");
const db = require("../db");
const { requireRole } = require("../middleware/auth");
const q = require("../lib/queue");
const router = express.Router();

router.use(requireRole("staff"));

router.get("/", (req, res) => {
  const list = db.prepare(
    `SELECT a.*, u.name, u.patient_id FROM appointments a
     JOIN users u ON u.id = a.user_id
     WHERE a.slot_date = ? AND a.status != 'cancelled'
     ORDER BY a.slot_time, a.id`
  ).all(q.today());
  const serving = list.find((a) => a.status === "called") || null;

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

  res.render("staff", { title: "Staff Queue", list, serving, stats, history, refresh: 30 });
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
    flash = { type: "success", text: `Verified and checked in: ${a.name} (${a.slot_time}).` };
  }
  req.session.flash = flash;
  res.redirect("/staff");
});

// Manual fallback if scanning is not possible
router.post("/checkin", (req, res) => {
  const token = (req.body.token || "").trim().replace(/^.*\//, "");
  res.redirect("/staff/checkin/" + encodeURIComponent(token));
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
  if (!["done", "absent"].includes(status)) {
    req.session.flash = { type: "danger", text: "Invalid status." };
    return res.redirect("/staff");
  }
  db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, req.params.id);
  req.session.flash = { type: "success", text: `Marked as ${status}.` };
  res.redirect("/staff");
});

module.exports = router;
