const express = require("express");
const db = require("../db");
const { apiLogin, apiRole } = require("../middleware/auth");
const q = require("../lib/queue");
const router = express.Router();

router.use(apiLogin);

// Reject non-numeric ids (e.g. /api/appointments/abc) with 400 before any query runs.
router.param("id", (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: "id must be a positive whole number." });
  next();
});

const publicFields = (a) => ({
  id: a.id, user_id: a.user_id, slot_date: a.slot_date, slot_time: a.slot_time,
  status: a.status, position: q.positionOf(a)
});

// GET /api/appointments  -> staff: all for ?date (default today); patient: own bookings
router.get("/appointments", (req, res) => {
  const u = req.session.user;
  const rows = u.role === "staff"
    ? db.prepare("SELECT * FROM appointments WHERE slot_date = ? ORDER BY slot_time, id").all(req.query.date || q.today())
    : db.prepare("SELECT * FROM appointments WHERE user_id = ? ORDER BY slot_date, slot_time").all(u.id);
  res.json(rows.map(publicFields));
});

// GET /api/appointments/:id
router.get("/appointments/:id", (req, res) => {
  const a = db.prepare("SELECT * FROM appointments WHERE id = ?").get(req.params.id);
  if (!a) return res.status(404).json({ error: "Appointment not found." });
  const u = req.session.user;
  if (u.role !== "staff" && a.user_id !== u.id) return res.status(403).json({ error: "Not your appointment." });
  res.json(publicFields(a));
});

// POST /api/appointments  { slot_date, slot_time }  (patients)
router.post("/appointments", apiRole("patient"), (req, res) => {
  const r = q.createAppointment(req.session.user.id, req.body.slot_date, req.body.slot_time);
  if (!r.ok) return res.status(r.code).json({ error: r.message });
  res.status(201).json(publicFields(r.appt));
});

// PATCH /api/appointments/:id/status  { status: "done" | "absent" }  (staff)
router.patch("/appointments/:id/status", apiRole("staff"), (req, res) => {
  if (!["done", "absent"].includes(req.body.status)) {
    return res.status(400).json({ error: 'status must be "done" or "absent".' });
  }
  const a = db.prepare("SELECT * FROM appointments WHERE id = ?").get(req.params.id);
  if (!a) return res.status(404).json({ error: "Appointment not found." });
  if (["done", "absent", "cancelled"].includes(a.status)) return res.status(409).json({ error: `Appointment is already ${a.status}.` });
  db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(req.body.status, a.id);
  res.json(publicFields(db.prepare("SELECT * FROM appointments WHERE id = ?").get(a.id)));
});

// DELETE /api/appointments/:id  (patient cancels own booked slot)
router.delete("/appointments/:id", apiRole("patient"), (req, res) => {
  const a = db.prepare("SELECT * FROM appointments WHERE id = ?").get(req.params.id);
  if (!a) return res.status(404).json({ error: "Appointment not found." });
  if (a.user_id !== req.session.user.id) return res.status(403).json({ error: "Not your appointment." });
  if (a.status !== "booked") return res.status(409).json({ error: "Only booked appointments can be cancelled." });
  db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(a.id);
  res.status(204).end();
});

module.exports = router;
