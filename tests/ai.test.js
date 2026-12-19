// Run with: npm test   (uses Node's built-in test runner; no extra packages)
const test = require("node:test");
const assert = require("node:assert");
const ai = require("../lib/ai");

const TODAY = "2026-12-21"; // a Monday
const SLOTS = [
  { date: "2026-12-21", time: "08:00", left: 5 }, { date: "2026-12-21", time: "14:00", left: 2 },
  { date: "2026-12-22", time: "09:00", left: 5 }, { date: "2026-12-22", time: "11:00", left: 5 },
  { date: "2026-12-22", time: "14:00", left: 5 }, { date: "2026-12-25", time: "10:00", left: 1 },
  { date: "2026-12-25", time: "15:00", left: 3 }
];
function withEnv(env, fn) {
  const old = {};
  for (const k of Object.keys(env)) { old[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  return Promise.resolve(fn()).finally(() => { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } });
}

test("cleanPreference rejects empty and too-long text, trims and strips control characters", () => {
  assert.strictEqual(ai.cleanPreference("   ").ok, false);
  assert.strictEqual(ai.cleanPreference(null).ok, false);
  assert.strictEqual(ai.cleanPreference("x".repeat(ai.MAX_LEN + 1)).ok, false);
  assert.strictEqual(ai.cleanPreference("  tomorrow \n\t morning ").text, "tomorrow morning");
});

test("mock: tomorrow morning picks the earliest matching slot", async () => {
  await withEnv({ AI_MODE: "mock", AI_MOCK_FAIL: undefined }, async () => {
    const r = await ai.suggestSlot("tomorrow morning", SLOTS, TODAY);
    assert.strictEqual(r.status, "ok");
    assert.deepStrictEqual(r.slot, { date: "2026-12-22", time: "09:00" });
  });
});

test("mock: 'friday after 2pm' respects the weekday and time limit", async () => {
  await withEnv({ AI_MODE: "mock", AI_MOCK_FAIL: undefined }, async () => {
    const r = await ai.suggestSlot("Friday after 2pm", SLOTS, TODAY);
    assert.strictEqual(r.status, "ok");
    assert.deepStrictEqual(r.slot, { date: "2026-12-25", time: "15:00" });
  });
});

test("mock: no matching slot returns no_match with a message", async () => {
  await withEnv({ AI_MODE: "mock", AI_MOCK_FAIL: undefined }, async () => {
    const r = await ai.suggestSlot("sunday morning", SLOTS, TODAY);
    assert.strictEqual(r.status, "no_match");
    assert.ok(r.message);
  });
});

test("fallback: simulated timeout, provider error and invalid answer never produce a slot", async () => {
  for (const [mode, expected] of [["timeout", "unavailable"], ["error", "unavailable"], ["invalid", "invalid"]]) {
    await withEnv({ AI_MODE: "mock", AI_MOCK_FAIL: mode }, async () => {
      const r = await ai.suggestSlot("tomorrow", SLOTS, TODAY);
      assert.strictEqual(r.status, expected, mode);
      assert.strictEqual(r.slot, undefined);
      assert.ok(r.message);
    });
  }
});

test("validateOutput rejects slots that are not in the open list (AI cannot invent a slot)", () => {
  assert.strictEqual(ai.validateOutput({ date: "2026-12-23", time: "09:00" }, SLOTS).status, "invalid");
  assert.strictEqual(ai.validateOutput("hello", SLOTS).status, "invalid");
  assert.strictEqual(ai.validateOutput({ none: true }, SLOTS).status, "no_match");
  assert.strictEqual(ai.validateOutput({ date: "2026-12-22", time: "09:00", reason: "ok" }, SLOTS).status, "ok");
});

test("validateOutput trims and caps the reason text", () => {
  const r = ai.validateOutput({ date: "2026-12-22", time: "09:00", reason: "  " + "a".repeat(500) }, SLOTS);
  assert.ok(r.reason.length <= 160);
});

test("http mode without AI_API_URL falls back safely", async () => {
  await withEnv({ AI_MODE: "http", AI_API_URL: undefined }, async () => {
    const r = await ai.suggestSlot("tomorrow", SLOTS, TODAY);
    assert.strictEqual(r.status, "unavailable");
  });
});

test("tooSoon enforces a cooldown per user", () => {
  assert.strictEqual(ai.tooSoon(9991), false);
  assert.strictEqual(ai.tooSoon(9991), true);
  assert.strictEqual(ai.tooSoon(9992), false);
});
