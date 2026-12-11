// Prefer better-sqlite3 if it is installed; otherwise use Node's built-in SQLite (Node 22.13+).
// Both expose the same prepare().get/all/run API, so the rest of the app does not change.
let db;
const file = process.env.DB_FILE || "clinic.db";
try {
  const Database = require("better-sqlite3");
  db = new Database(file);
  console.log("[db] using better-sqlite3");
} catch (e) {
  const { DatabaseSync } = require("node:sqlite");
  db = new DatabaseSync(file);
  console.log("[db] using built-in node:sqlite");
}
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
const bcrypt = require("bcryptjs");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient','staff'))
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  slot_date TEXT NOT NULL,
  slot_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked'
    CHECK (status IN ('booked','checked_in','called','done','absent','cancelled')),
  qr_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// Seed one staff account (from .env) so the staff side can be tested.
const staffId = process.env.STAFF_PATIENT_ID || "staff01";
if (!db.prepare("SELECT 1 FROM users WHERE patient_id = ?").get(staffId)) {
  const hash = bcrypt.hashSync(process.env.STAFF_PASSWORD || "ChangeMe123", 10);
  db.prepare("INSERT INTO users (patient_id, name, password_hash, role) VALUES (?, ?, ?, 'staff')")
    .run(staffId, "Clinic Staff", hash);
}

module.exports = db;
