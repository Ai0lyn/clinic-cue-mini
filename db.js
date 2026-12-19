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
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// Short check-in code (e.g. K7M4QX) typed by staff when scanning is not possible.
// Added with ALTER TABLE so databases created before this feature keep working.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O/1/I to avoid look-alike mistakes
function newShortCode() {
  const crypto = require("crypto");
  for (;;) {
    let c = "";
    for (let i = 0; i < 6; i++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (!db.prepare("SELECT 1 FROM appointments WHERE short_code = ?").get(c)) return c;
  }
}
if (!db.prepare("PRAGMA table_info(appointments)").all().some((col) => col.name === "short_code")) {
  db.exec("ALTER TABLE appointments ADD COLUMN short_code TEXT");
}
db.prepare("SELECT id FROM appointments WHERE short_code IS NULL").all()
  .forEach((r) => db.prepare("UPDATE appointments SET short_code = ? WHERE id = ?").run(newShortCode(), r.id));
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_short_code ON appointments(short_code)");
db.newShortCode = newShortCode;

// Seed one default notice (staff can edit or delete it from /staff/notices).
if (!db.prepare("SELECT 1 FROM notices LIMIT 1").get()) {
  db.prepare("INSERT INTO notices (title, body) VALUES (?, ?)").run(
    "Please arrive ahead of your scheduled appointment.",
    "Patients who arrive late, or who are not present when their name is called, may be skipped in the queue or marked absent, and may need to book a new slot. Arriving early and checking in with your QR code helps keep the queue moving for everyone."
  );
}

// Seed one staff account (from .env) so the staff side can be tested.
const staffId = process.env.STAFF_PATIENT_ID || "staff01";
if (!db.prepare("SELECT 1 FROM users WHERE patient_id = ?").get(staffId)) {
  const hash = bcrypt.hashSync(process.env.STAFF_PASSWORD || "ChangeMe123", 10);
  db.prepare("INSERT INTO users (patient_id, name, password_hash, role) VALUES (?, ?, ?, 'staff')")
    .run(staffId, "Clinic Staff", hash);
}

module.exports = db;
