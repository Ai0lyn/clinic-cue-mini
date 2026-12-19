// One place for "what time is it at the clinic?".
// Servers (like Render) usually run in UTC, which would make the clinic's "today" and "passed" slots wrong.
// So all clinic time logic uses a fixed time zone. Default: Philippines. Change with CLINIC_TZ in .env.
const TZ = process.env.CLINIC_TZ || "Asia/Manila";

function pad(n) { return String(n).padStart(2, "0"); }

function now() {
  const parts = {};
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date()).forEach((p) => { parts[p.type] = p.value; });
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// Minutes from now (clinic time) until the given slot start. Negative once it has passed.
function minutesUntil(date, time) {
  const n = now();
  const [y1, m1, d1] = date.split("-").map(Number);
  const [y0, m0, d0] = n.date.split("-").map(Number);
  const dayDiff = Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y0, m0 - 1, d0)) / 86400000);
  const [h, m] = time.split(":").map(Number);
  return dayDiff * 1440 + (h * 60 + m) - n.minutes;
}

// "13:00" -> "1:00 PM"
function fmtTime(t) {
  if (!/^\d{1,2}:\d{2}$/.test(t || "")) return t || "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`;
}

module.exports = { TZ, now, addDays, minutesUntil, fmtTime };
