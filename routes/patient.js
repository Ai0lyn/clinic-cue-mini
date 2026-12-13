const express = require("express");
const QRCode = require("qrcode");
const db = require("../db");
const { requireRole } = require("../middleware/auth");
const q = require("../lib/queue");
const router = express.Router();

// Turn minutes into text like "2 hr 15 min" or "1 day 3 hr"
function formatGap(mins) {
  const m = Math.abs(mins);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
  if (d) return `${d} day${d > 1 ? "s" : ""}${h ? ` ${h} hr` : ""}`;
  if (h) return `${h} hr${r ? ` ${r} min` : ""}`;
  return `${r} min`;
}

router.use(["/schedule", "/book", "/my-queue", "/records", "/appointments"], requireRole("patient"));

// Old address kept so earlier links still work
router.get("/book", (req, res) => res.redirect("/schedule"));

router.get("/schedule", (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "") ? req.query.date : q.today();
  res.render("schedule", { title: "Book a Slot", capacity: q.CAPACITY, date, min: q.today(), max: q.maxDate(), slots: q.slotAvailability(date) });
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
  const records = rows.map((a) => ({ date: a.slot_date, time: a.slot_time, label: labels[a.status][0], badge: labels[a.status][1] }));
  res.render("records", { title: "Records", records });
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

module.exports = router;
