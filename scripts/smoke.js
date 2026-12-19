// Deployment smoke test (Lab 12). Start the app first, then run:  npm run smoke
// Optional: SMOKE_URL=https://your-deployed-address npm run smoke
const base = process.env.SMOKE_URL || process.env.BASE_URL || "http://localhost:" + (process.env.PORT || 3000);

const checks = [
  ["GET /health returns 200", "GET", "/health", null, 200],
  ["GET / (Home) returns 200", "GET", "/", null, 200],
  ["GET /about returns 200", "GET", "/about", null, 200],
  ["GET /services returns 200", "GET", "/services", null, 200],
  ["GET /login returns 200", "GET", "/login", null, 200],
  ["GET /xyz returns the custom 404", "GET", "/xyz", null, 404],
  ["GET /schedule while logged out redirects to login", "GET", "/schedule", null, 302],
  ["GET /staff while logged out redirects to login", "GET", "/staff", null, 302],
  ["GET /api/appointments while logged out returns 401", "GET", "/api/appointments", null, 401],
  ["Malformed JSON to the API returns 4xx, not 500", "POST", "/api/appointments", "{bad json", [400, 401]]
];

(async () => {
  let failed = 0;
  for (const [name, method, path, body, expected] of checks) {
    try {
      const res = await fetch(base + path, {
        method, redirect: "manual", body: body || undefined,
        headers: body ? { "Content-Type": "application/json" } : {}
      });
      const ok = Array.isArray(expected) ? expected.includes(res.status) : res.status === expected;
      console.log(`${ok ? "PASS" : "FAIL"}  ${name}  (got ${res.status})`);
      if (!ok) failed++;
    } catch (e) {
      console.log(`FAIL  ${name}  (${e.message})`);
      failed++;
    }
  }
  console.log(failed ? `\n${failed} check(s) failed against ${base}` : `\nAll checks passed against ${base}`);
  process.exit(failed ? 1 : 0);
})();
