const express = require("express");
const bcrypt = require("bcryptjs");
const QRCode = require("qrcode");
const db = require("../db");
const { requireRole } = require("../middleware/auth");
const q = require("../lib/queue");
const ai = require("../lib/ai");
const router = express.Router();

// Turn minutes into text like "2 hr 15 min" or "1 day 3 hr"
function formatGap(mins) {
  const m = Math.abs(mins);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
  if (d) return `${d} day${d > 1 ? "s" : ""}${h ? ` ${h} hr` : ""}`;
  if (h) return `${h} hr${r ? ` ${r} min` : ""}`;
  return `${r} min`;
}

router.use(["/schedule", "/book", "/my-queue", "/records", "/appointments", "/profile"], requireRole("patient"));

// Old address kept so earlier links still work
router.get("/book", (req, res) => res.redirect("/schedule"));

function renderSchedule(res, date, aiState, status, reschedule) {
  res.status(status || 200).render("schedule", {
    title: "Book a Slot", capacity: q.CAPACITY, date, min: q.today(), max: q.maxDate(),
    slots: q.slotAvailability(date), ai: aiState || null, aiMaxLen: ai.MAX_LEN, reschedule: reschedule || null
  });
}

router.get("/schedule", (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "") ? req.query.date : q.today();
  // ?reschedule=<id> turns the page into "move my booking" mode (only for the patient's own booked appointment)
  let reschedule = null;
  if (/^\d+$/.test(req.query.reschedule || "")) {
    const own = db.prepare("SELECT id FROM appointments WHERE id = ? AND user_id = ? AND status = 'booked'").get(req.query.reschedule, req.session.user.id);
    if (own) reschedule = own.id;
  }
  renderSchedule(res, date, null, 200, reschedule);
});

// AI-assisted feature: suggest ONE open slot from a short free-text preference. It never books anything.
router.post("/schedule/suggest", async (req, res, next) => {
  try {
    const date = q.today();
    const pref = ai.cleanPreference(req.body.preference);
    if (!pref.ok) return renderSchedule(res, date, { preference: String(req.body.preference || "").slice(0, ai.MAX_LEN), error: pref.message }, 400);
    if (ai.tooSoon(req.session.user.id)) {
      return renderSchedule(res, date, { preference: pref.text, error: "Please wait a few seconds before asking again." }, 429);
    }
    const result = await ai.suggestSlot(pref.text, q.upcomingOpenSlots(), q.today());
    renderSchedule(res, date, { preference: pref.text, result });
  } catch (err) { next(err); }
});

router.post("/schedule", (req, res) => {
  const result = q.createAppointment(req.session.user.id, req.body.slot_date, req.body.slot_time);
  if (!result.ok) {
    req.session.flash = { type: "danger", text: result.message };
    return res.redirect("/schedule?date=" + encodeURIComponent(req.body.slot_date || ""));
  }
  req.session.flash = { type: "success", text: "Slot booked! Show your QR code at the clinic." };
  res.redirect("/my-queue");
});

router.get("/my-queue", async (req, res, next) => {
  try {
    const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
    const rows = db.prepare(
      "SELECT * FROM appointments WHERE user_id = ? AND slot_date >= ? ORDER BY slot_date, slot_time"
    ).all(req.session.user.id, q.today());

    const appointments = [];
    for (const a of rows) {
      const waiting = q.ACTIVE.includes(a.status);
      // Minutes until the slot (negative once the slot time has passed)
      const [hh, mm] = a.slot_time.split(":").map(Number);
      const slotAt = new Date(`${a.slot_date}T00:00:00`);
      slotAt.setHours(hh, mm, 0, 0);
      const minutesLeft = Math.round((slotAt - new Date()) / 60000);
      appointments.push({
        ...a,
        minutesLeft,
        gapText: formatGap(minutesLeft),
        position: a.slot_date === q.today() ? q.positionOf(a) : null,
        qr: waiting ? await QRCode.toDataURL(`${base}/staff/checkin/${a.qr_token}`, { width: 220 }) : null
      });
    }
    res.render("my-queue", { title: "My Queue", appointments, today: q.today(), refresh: 20 });
  } catch (err) { next(err); }
});

router.get("/records", (req, res) => {
  const labels = {
    booked: ["Upcoming", "bg-warning text-dark"], checked_in: ["Checked in", "bg-info text-dark"],
    called: ["Now serving", "bg-primary"], done: ["Completed", "bg-success"],
    absent: ["Absent", "bg-secondary"], cancelled: ["Cancelled", "bg-danger"]
  };
  const rows = db.prepare("SELECT * FROM appointments WHERE user_id = ? ORDER BY slot_date DESC, slot_time DESC").all(req.session.user.id);
  const records = rows.map((a) => ({ id: a.id, cancelled: a.status === "cancelled", date: a.slot_date, time: a.slot_time, label: labels[a.status][0], badge: labels[a.status][1] }));
  res.render("records", { title: "Records", records });
});

// Update: reschedule one of my booked appointments
router.post("/appointments/:id/reschedule", (req, res) => {
  const r = /^\d+$/.test(req.params.id)
    ? q.rescheduleAppointment(req.session.user.id, Number(req.params.id), req.body.slot_date, req.body.slot_time)
    : { ok: false, message: "Invalid appointment." };
  if (!r.ok) {
    req.session.flash = { type: "danger", text: r.message };
    return res.redirect(`/schedule?reschedule=${encodeURIComponent(req.params.id)}&date=${encodeURIComponent(req.body.slot_date || "")}`);
  }
  req.session.flash = { type: "success", text: "Booking moved. Your QR code is unchanged." };
  res.redirect("/my-queue");
});

// Delete: remove a CANCELLED appointment from my history
router.post("/appointments/:id/delete", (req, res) => {
  const info = db.prepare("DELETE FROM appointments WHERE id = ? AND user_id = ? AND status = 'cancelled'").run(req.params.id, req.session.user.id);
  req.session.flash = info.changes
    ? { type: "success", text: "Removed from your records." }
    : { type: "danger", text: "Only cancelled appointments can be removed." };
  res.redirect("/records");
});

router.post("/appointments/:id/cancel", (req, res) => {
  const info = db.prepare(
    "UPDATE appointments SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'booked'"
  ).run(req.params.id, req.session.user.id);
  req.session.flash = info.changes
    ? { type: "success", text: "Booking cancelled." }
    : { type: "danger", text: "That booking cannot be cancelled." };
  res.redirect("/my-queue");
});

// ----- My Profile: Read, Update (name, password), Delete (account) -----
router.get("/profile", (req, res) => {
  res.render("profile", { title: "My Profile", errors: {}, form: { name: req.session.user.name, patient_id: req.session.user.patient_id } });
});

router.post("/profile", (req, res) => {
  const name = (req.body.name || "").trim();
  const pid = (req.body.patient_id || "").trim();
  const current = req.body.current_password || "";
  const next = req.body.new_password || "";
  const errors = {};
  if (name.length < 2 || name.length > 60) errors.name = "Name must be 2-60 characters.";
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.session.user.id);
  if (!/^[A-Za-z0-9-]{4,20}$/.test(pid)) errors.patient_id = "Patient ID: 4-20 letters, numbers or dashes.";
  else if (db.prepare("SELECT 1 FROM users WHERE patient_id = ? AND id != ?").get(pid, user.id)) errors.patient_id = "That Patient ID is already registered.";
  const idChanged = pid !== user.patient_id;
  if (next || idChanged) {                      // changing the password or the login ID needs the current password
    if (!bcrypt.compareSync(current, user.password_hash)) errors.current_password = "Enter your current password to change your Patient ID or password.";
  }
  if (next && next.length < 8) errors.new_password = "New password must be at least 8 characters.";
  if (Object.keys(errors).length) return res.status(400).render("profile", { title: "My Profile", errors, form: { name, patient_id: pid } });

  db.prepare("UPDATE users SET name = ?, patient_id = ? WHERE id = ?").run(name, pid, user.id);
  req.session.user.patient_id = pid;
  if (next) db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(bcrypt.hashSync(next, 10), user.id);
  req.session.user.name = name;
  req.session.flash = { type: "success", text: next ? "Profile and password updated." : "Profile updated." };
  res.redirect("/profile");
});

router.post("/profile/delete", (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.session.user.id);
  if (!bcrypt.compareSync(req.body.confirm_password || "", user.password_hash)) {
    return res.status(400).render("profile", { title: "My Profile", errors: { confirm_password: "Password is incorrect. Account not deleted." }, form: { name: user.name, patient_id: user.patient_id } });
  }
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM appointments WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  req.session.destroy(() => res.redirect("/"));
});

module.exports = router;
