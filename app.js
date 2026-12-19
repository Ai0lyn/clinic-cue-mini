require("dotenv").config();
// Hosts like Render run on UTC. Use the clinic's local time so "today" and "slot already passed" are correct.
process.env.TZ = process.env.APP_TZ || "Asia/Manila";
const express = require("express");
const session = require("express-session");
const path = require("path");
const db = require("./db");
const q = require("./lib/queue");
const { getUpcomingHolidays } = require("./lib/externalApi");

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === "production";

// Lab 12: refuse to start in production with a missing or default secret.
if (isProd && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.startsWith("change-this"))) {
  console.error("SESSION_SECRET must be set to a long random value when NODE_ENV=production.");
  process.exit(1);
}
if (isProd) app.set("trust proxy", 1);   // needed for secure cookies behind a hosting proxy
app.disable("x-powered-by");

app.set("view engine", "ejs");
app.locals.fmtTime = q.fmtTime;
app.set("views", path.join(__dirname, "views"));

// Lab 8: simple request log (time, method, URL, status, duration). Static files are served before this line.
app.use(express.static(path.join(__dirname, "public")));
app.use((req, res, next) => {
  const started = Date.now();
  res.on("finish", () => console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`));
  next();
});
// Basic security headers
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin" });
  next();
});

app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(express.json({ limit: "10kb" }));
app.use(session({
  secret: process.env.SESSION_SECRET || "dev-only-secret",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "true" }
}));

// Make the logged-in user and one-time flash message available to every view.
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

// ----- Lab 3 style pages: simple routes that pass dynamic data to the views -----
app.get("/", async (req, res, next) => {
  try {
  // Patients see their next appointment and queue position (from the database)
  let queue = null;
  if (req.session.user && req.session.user.role === "patient") {
    const a = db.prepare(
      `SELECT * FROM appointments WHERE user_id = ? AND slot_date >= ? AND status IN ('booked','checked_in','called')
       ORDER BY slot_date, slot_time LIMIT 1`
    ).get(req.session.user.id, q.today());
    if (a) {
      queue = { appointment: `${a.slot_date} at ${q.fmtTime(a.slot_time)}`, position: a.slot_date === q.today() ? q.positionOf(a) : null };
    }
  }
  const holidays = await getUpcomingHolidays();   // Lab 9: external API data
  const notices = db.prepare("SELECT * FROM notices ORDER BY id DESC").all();   // Lab 7: Read
  res.render("home", { title: "Home", queue: queue, holidays: holidays, notices: notices });
  } catch (err) { next(err); }
});

app.get("/about", (req, res) => {
  res.render("about", { title: "About" });
});

app.get("/services", (req, res) => {
  const services = [
    { name: "Patient Registration", description: "Register once so booking is faster next time.", link: "/register", button: "Register" },
    { name: "Schedule and Book", description: "See which appointment times are open and book a slot.", link: "/schedule", button: "Go to Schedule" },
    { name: "My Queue and QR Code", description: "See your queue position and show your QR code to check in.", link: "/my-queue", button: "Open My Queue" },
    { name: "My Records", description: "Check your past and upcoming visits.", link: "/records", button: "View Records" }
  ];

  const staffServices = [
    { name: "Staff Queue", description: "Today's queue, QR scan, check-in and call next patient.", link: "/staff", button: "Open Queue" },
    { name: "Patient Records", description: "Add, edit, search and delete patient appointment records.", link: "/staff/records", button: "Manage Records" },
    { name: "Patients", description: "Edit patient names and Patient IDs, or remove accounts.", link: "/staff/patients", button: "Manage Patients" },
    { name: "Clinic Notices", description: "Post, edit and delete notices shown on the Home page.", link: "/staff/notices", button: "Manage Notices" },
    { name: "Reports and Graphs", description: "Percentages and graphs of appointments by month and year.", link: "/staff/reports", button: "View Reports" }
  ];
  const isStaff = req.session.user && req.session.user.role === "staff";
  res.render("services", { title: "Services", services: isStaff ? staffServices : services });
});

// Lab 12: health check used by the deployment smoke test.
app.get("/health", (req, res) => {
  try { db.prepare("SELECT 1").get(); res.json({ status: "ok" }); }
  catch (e) { res.status(503).json({ status: "database unavailable" }); }
});

// ----- Added for the mini project: feature routers -----
app.use("/", require("./routes/auth"));
app.use("/", require("./routes/patient"));
app.use("/staff", require("./routes/staff"));
app.use("/api", require("./routes/api"));

// 404 handler
app.use((req, res) => {
  res.status(404).render("404", { title: "Page Not Found" });
});

// Central error handler (logs the real error, shows a safe message).
// Client mistakes (e.g. malformed JSON, body too large) keep their 4xx status instead of becoming a 500.
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, status >= 500 ? err : err.message);
  const isApi = req.originalUrl.startsWith("/api");
  if (status >= 400 && status < 500) {
    const msg = err.type === "entity.parse.failed" ? "Malformed JSON body."
      : err.type === "entity.too.large" ? "Request body is too large."
      : "Bad request.";
    return isApi ? res.status(status).json({ error: msg })
                 : res.status(status).render("error", { title: "Error", code: status, message: msg });
  }
  if (isApi) return res.status(500).json({ error: "Internal server error." });
  res.status(500).render("error", { title: "Error", code: 500, message: "Something went wrong. Please try again." });
});

app.listen(PORT, () => console.log(`Clinic Cue running at http://localhost:${PORT}`));
