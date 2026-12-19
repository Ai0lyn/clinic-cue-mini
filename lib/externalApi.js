// Lab 9: consume an external public API (Nager.Date public holidays) and show selected data in the UI.
// Handles: timeout, HTTP errors, network errors, bad responses, and "no data" results.
const BASE_URL = process.env.HOLIDAYS_API_BASE || "https://date.nager.at/api/v3/publicholidays";
const COUNTRY = process.env.HOLIDAY_COUNTRY || "PH";
const TIMEOUT_MS = Number(process.env.HOLIDAYS_TIMEOUT_MS) || 4000;   // set to 1 in .env to demonstrate the timeout message
const CACHE_MS = 6 * 60 * 60 * 1000; // holidays rarely change, so cache for 6 hours
let cache = { at: 0, data: null };

function pad(n) { return String(n).padStart(2, "0"); }
function todayStr() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function formatDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

async function fetchYear(year, signal) {
  const res = await fetch(`${BASE_URL}/${year}/${COUNTRY}`, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) { const e = new Error(`status ${res.status}`); e.httpStatus = res.status; throw e; }
  const json = await res.json();                                   // parse JSON
  if (!Array.isArray(json)) throw new Error("unexpected response");
  return json;
}

async function getUpcomingHolidays() {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const year = new Date().getFullYear();
    // This year and next year, so the list is never empty at the end of December
    const results = await Promise.allSettled([fetchYear(year, controller.signal), fetchYear(year + 1, controller.signal)]);
    if (!results.some((r) => r.status === "fulfilled")) throw results[0].reason;

    const today = todayStr();
    const upcoming = results
      .filter((r) => r.status === "fulfilled").flatMap((r) => r.value)
      .filter((h) => h.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3)
      .map((h) => ({                                              // show only selected fields
        date: h.date, label: formatDate(h.date),
        name: h.name || h.localName || "Holiday", localName: h.localName || ""
      }));

    if (upcoming.length === 0) {                                  // no-data condition
      return { status: "empty", items: [], message: "No upcoming public holidays were found." };
    }
    const data = { status: "ok", items: upcoming, message: "" };
    cache = { at: Date.now(), data };
    return data;
  } catch (err) {
    console.error("[holidays]", err.name === "AbortError" ? "request timed out" : err.message);
    let message = "Holiday information is unavailable right now.";
    if (err.name === "AbortError") message = "The holiday service took too long to respond.";
    else if (err.httpStatus) message = `The holiday service returned status ${err.httpStatus}.`;
    return { status: "error", items: [], message };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { getUpcomingHolidays };
