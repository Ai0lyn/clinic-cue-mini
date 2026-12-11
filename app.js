require("dotenv").config();
const express = require("express");
const session = require("express-session");
const path = require("path");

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

app.use("/", require("./routes/auth"));
app.use("/", require("./routes/patient"));
app.use("/staff", require("./routes/staff"));
app.use("/api", require("./routes/api"));

// 404 handler
app.use((req, res) => {
  res.status(404).render("error", { title: "Not Found", code: 404, message: "The page you requested does not exist." });
});

// Central error handler (logs the real error, shows a safe message)
app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  if (req.originalUrl.startsWith("/api")) return res.status(500).json({ error: "Internal server error." });
  res.status(500).render("error", { title: "Error", code: 500, message: "Something went wrong. Please try again." });
});

app.listen(PORT, () => console.log(`Clinic Cue running at http://localhost:${PORT}`));
