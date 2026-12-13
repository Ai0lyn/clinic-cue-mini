require("dotenv").config();
const express = require("express");
const session = require("express-session");
const path = require("path");
const db = require("./db");
const q = require("./lib/queue");
const { getUpcomingHolidays } = require("./lib/externalApi");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use(session({
  secret: process.env.SESSION_SECRET || "dev-only-secret",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax" }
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
      queue = { appointment: `${a.slot_date} at ${a.slot_time}`, position: a.slot_date === q.today() ? q.positionOf(a) : null };
    }
  }
  const holidays = await getUpcomingHolidays();   // Lab 9: external API data
  res.render("home", { title: "Home", queue: queue, holidays: holidays });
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

  res.render("services", { title: "Services", services: services });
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

// Central error handler (logs the real error, shows a safe message)
app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  if (req.originalUrl.startsWith("/api")) return res.status(500).json({ error: "Internal server error." });
  res.status(500).render("error", { title: "Error", code: 500, message: "Something went wrong. Please try again." });
});

app.listen(PORT, () => console.log(`Clinic Cue running at http://localhost:${PORT}`));
