const crypto = require("crypto");
const db = require("../db");

const SLOTS = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00"];
const CAPACITY = 5;
const ACTIVE = ["booked", "checked_in"];

function pad(n) { return String(n).padStart(2, "0"); }
function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function today() { return dateStr(new Date()); }
function maxDate() { const d = new Date(); d.setDate(d.getDate() + 7); return dateStr(d); }

// True if the slot start time has already passed (only possible for today's date)
function isPast(date, time) {
  if (date !== today()) return date < today();
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  return h * 60 + m <= now.getHours() * 60 + now.getMinutes();
}

// Position among today's waiting patients (booked or checked in), ordered by slot then id.
function positionOf(a) {
  if (!ACTIVE.includes(a.status)) return null;
  const row = db.prepare(
    `SELECT COUNT(*) AS c FROM appointments
     WHERE slot_date = ? AND status IN ('booked','checked_in')
     AND (slot_time < ? OR (slot_time = ? AND id < ?))`
  ).get(a.slot_date, a.slot_time, a.slot_time, a.id);
  return row.c + 1;
}

function slotAvailability(date) {
  return SLOTS.map((time) => {
    const used = db.prepare(
      `SELECT COUNT(*) AS c FROM appointments
       WHERE slot_date = ? AND slot_time = ? AND status NOT IN ('cancelled')`
    ).get(date, time).c;
    return { time, left: Math.max(CAPACITY - used, 0), past: isPast(date, time) };
  });
}

// Open (not full, not passed) slots from today to the booking limit. Used by the AI suggestion feature.
function upcomingOpenSlots() {
  const out = [];
  const limit = maxDate();
  for (let i = 0; i <= 7; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    const ds = dateStr(d);
    if (ds > limit) break;
    slotAvailability(ds).forEach((s) => { if (s.left > 0 && !s.past) out.push({ date: ds, time: s.time, left: s.left }); });
  }
  return out;
}

// Server-side validation + insert. Returns { ok, code, message, appt }.
function createAppointment(userId, date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return { ok: false, code: 400, message: "Choose a valid date." };
  if (date < today() || date > maxDate()) return { ok: false, code: 400, message: "Date must be within the next 7 days." };
  if (!SLOTS.includes(time)) return { ok: false, code: 400, message: "Choose a valid time slot." };

  if (isPast(date, time)) return { ok: false, code: 400, message: "That time slot has already passed. Pick a later slot." };

  const dup = db.prepare(
    `SELECT 1 FROM appointments WHERE user_id = ? AND slot_date = ? AND status IN ('booked','checked_in','called')`
  ).get(userId, date);
  if (dup) return { ok: false, code: 409, message: "You already have a booking on that date." };

  const slot = slotAvailability(date).find((s) => s.time === time);
  if (slot.left <= 0) return { ok: false, code: 409, message: "That slot is full. Pick another time." };

  const token = crypto.randomBytes(16).toString("hex");
  const info = db.prepare(
    "INSERT INTO appointments (user_id, slot_date, slot_time, qr_token, short_code) VALUES (?, ?, ?, ?, ?)"
  ).run(userId, date, time, token, db.newShortCode());
  return { ok: true, code: 201, appt: db.prepare("SELECT * FROM appointments WHERE id = ?").get(info.lastInsertRowid) };
}

// Update: move one of the patient's own BOOKED appointments to another open slot (QR token stays the same).
function rescheduleAppointment(userId, apptId, date, time) {
  const a = db.prepare("SELECT * FROM appointments WHERE id = ? AND user_id = ?").get(apptId, userId);
  if (!a) return { ok: false, code: 404, message: "Appointment not found." };
  if (a.status !== "booked") return { ok: false, code: 409, message: "Only booked appointments can be rescheduled." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return { ok: false, code: 400, message: "Choose a valid date." };
  if (date < today() || date > maxDate()) return { ok: false, code: 400, message: "Date must be within the next 7 days." };
  if (!SLOTS.includes(time)) return { ok: false, code: 400, message: "Choose a valid time slot." };
  if (isPast(date, time)) return { ok: false, code: 400, message: "That time slot has already passed. Pick a later slot." };
  if (a.slot_date === date && a.slot_time === time) return { ok: false, code: 409, message: "You are already booked for that slot." };

  const dup = db.prepare(
    `SELECT 1 FROM appointments WHERE user_id = ? AND slot_date = ? AND id != ? AND status IN ('booked','checked_in','called')`
  ).get(userId, date, a.id);
  if (dup) return { ok: false, code: 409, message: "You already have another booking on that date." };

  const slot = slotAvailability(date).find((s) => s.time === time);
  if (slot.left <= 0) return { ok: false, code: 409, message: "That slot is full. Pick another time." };

  db.prepare("UPDATE appointments SET slot_date = ?, slot_time = ? WHERE id = ?").run(date, time, a.id);
  return { ok: true, code: 200 };
}

module.exports = { rescheduleAppointment, isPast, SLOTS, CAPACITY, ACTIVE, today, maxDate, positionOf, slotAvailability, upcomingOpenSlots, createAppointment };
