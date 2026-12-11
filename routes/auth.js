const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db");
const router = express.Router();

router.get("/", (req, res) => res.render("home", { title: "Home" }));

router.get("/register", (req, res) => res.render("register", { title: "Register", errors: {}, form: {} }));

router.post("/register", (req, res) => {
  const form = {
    patient_id: (req.body.patient_id || "").trim(),
    name: (req.body.name || "").trim()
  };
  const password = req.body.password || "";
  const errors = {};

  if (!/^[A-Za-z0-9-]{4,20}$/.test(form.patient_id)) errors.patient_id = "Patient ID: 4-20 letters, numbers or dashes.";
  if (form.name.length < 2 || form.name.length > 60) errors.name = "Name must be 2-60 characters.";
  if (password.length < 8) errors.password = "Password must be at least 8 characters.";
  if (!errors.patient_id && db.prepare("SELECT 1 FROM users WHERE patient_id = ?").get(form.patient_id)) {
    errors.patient_id = "That Patient ID is already registered.";
  }
  if (Object.keys(errors).length) return res.status(400).render("register", { title: "Register", errors, form });

  // Parameterized query + hashed password
  db.prepare("INSERT INTO users (patient_id, name, password_hash, role) VALUES (?, ?, ?, 'patient')")
    .run(form.patient_id, form.name, bcrypt.hashSync(password, 10));
  req.session.flash = { type: "success", text: "Account created. You can log in now." };
  res.redirect("/login");
});

router.get("/login", (req, res) => res.render("login", { title: "Login", error: null }));

router.post("/login", (req, res) => {
  const patientId = (req.body.patient_id || "").trim();
  const user = db.prepare("SELECT * FROM users WHERE patient_id = ?").get(patientId);
  if (!user || !bcrypt.compareSync(req.body.password || "", user.password_hash)) {
    return res.status(401).render("login", { title: "Login", error: "Invalid Patient ID or password." });
  }
  req.session.regenerate((err) => {
    if (err) throw err;
    req.session.user = { id: user.id, patient_id: user.patient_id, name: user.name, role: user.role };
    res.redirect(user.role === "staff" ? "/staff" : "/my-queue");
  });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

module.exports = router;
