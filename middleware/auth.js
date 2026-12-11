function requireLogin(req, res, next) {
  if (!req.session.user) {
    req.session.flash = { type: "warning", text: "Please log in first." };
    return res.redirect("/login");
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.user) {
      req.session.flash = { type: "warning", text: "Please log in first." };
      return res.redirect("/login");
    }
    if (req.session.user.role !== role) {
      return res.status(403).render("error", { title: "Forbidden", code: 403, message: "You do not have permission to view this page." });
    }
    next();
  };
}

// JSON versions for the REST API (no redirects).
function apiLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Authentication required." });
  next();
}
function apiRole(role) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: "Authentication required." });
    if (req.session.user.role !== role) return res.status(403).json({ error: "Forbidden for your role." });
    next();
  };
}

module.exports = { requireLogin, requireRole, apiLogin, apiRole };
