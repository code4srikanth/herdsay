// End-to-end HTTP test against a running server (no browser, no keys needed).
//   node scripts/smoke.mjs [baseUrl]      default http://localhost:3000
// Covers the core flow + both guard scenarios + ingestion validation.
const BASE = process.argv[2] || process.env.BASE_URL || "http://localhost:3000";
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "  ✓" : "  ✗"} ${msg}`);
  if (!cond) failures++;
};
const j = async (path, opts = {}) => {
  const t0 = Date.now();
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body, ms: Date.now() - t0 };
};
const sim = (cowId, scenario) => j("/api/simulate", { method: "POST", body: { cowId, scenario } });
const cow = async (id) => (await j("/api/state")).body.cows.find((c) => c.id === id);

console.log(`Herdsay smoke test → ${BASE}\n`);

console.log("health + seed");
const h = await j("/api/health");
ok(h.status === 200 && h.body.db === "ok", `health ok, db=${h.body?.db}`);
ok(h.body.mode === "offline", `no keys → offline demo mode (${h.body.label})`);
await sim(null, "reset");
let s = (await j("/api/state")).body;
ok(s.cows.length === 4, `4 cows on one farm: ${s.cows.map((c) => c.name).join(", ")}`);
ok(new Set(s.cows.map((c) => s.farm.id)).size === 1 && s.farm.village === "Shamshabad", `farm: ${s.farm.name}, ${s.farm.village}`);
ok(s.cows.every((c) => c.status === "NORMAL" && c.collar === "connected"), "all NORMAL, collars connected");
ok(s.cows.find((c) => c.id === "cow-gauri").calvingDueDays === 5, "Gauri calving due in 5 days");

console.log("\ningestion validation");
const good = { collarId: "HS-C-002", timestamp: new Date(Date.now() - 5 * 60000).toISOString(), activity: 60, ruminationMin: 30, lyingMin: 30, battery: 90, signal: 90 };
ok((await j("/api/collar/readings", { method: "POST", body: good })).status === 200, "valid reading accepted");
ok((await j("/api/collar/readings", { method: "POST", body: good })).status === 409, "duplicate reading rejected (409)");
ok((await j("/api/collar/readings", { method: "POST", body: { ...good, timestamp: new Date(Date.now() + 3600e3).toISOString() } })).status === 400, "future timestamp rejected (400)");
ok((await j("/api/collar/readings", { method: "POST", body: { ...good, timestamp: new Date().toISOString(), ruminationMin: 75 } })).status === 400, "out-of-range rejected (400)");
ok((await j("/api/collar/readings", { method: "POST", body: { ...good, collarId: "NOPE" } })).status === 404, "unknown collar rejected (404)");

console.log("\nguard: collar removed");
await sim(null, "reset");
let r = await sim("cow-gauri", "collar_removed");
ok(r.status === 200, "simulated 3 flat readings");
let g = await cow("cow-gauri");
ok(g.status === "CHECK_COLLAR", `Gauri → ${g.status}`);
s = (await j("/api/state")).body;
ok(s.alerts.length === 1 && s.alerts[0].type === "COLLAR_ISSUE" && s.alerts[0].calls.length === 0, "COLLAR_ISSUE alert, no call");

console.log("\nguard: single mild blip");
await sim(null, "reset");
await sim("cow-gauri", "blip");
g = await cow("cow-gauri");
ok(g.status === "NORMAL" || g.status === "WATCH", `Gauri → ${g.status}`);
s = (await j("/api/state")).body;
ok(s.alerts.every((a) => a.calls.length === 0), "no call made");

console.log("\nguard: same restless pattern, cow NOT pregnant");
await sim(null, "reset");
await sim("cow-lakshmi", "calving");
const l = await cow("cow-lakshmi");
s = (await j("/api/state")).body;
ok(l.status === "WATCH", `Lakshmi → ${l.status} (vet decides, no auto call)`);
ok(s.alerts.every((a) => a.calls.length === 0), "no call made");

console.log("\ncore flow: calving trouble → Hindi call → Telugu summary");
await sim(null, "reset");
r = await sim("cow-gauri", "calving");
const callId = r.body.ingestion.results.find((x) => x.callId)?.callId;
ok(Boolean(callId), `call created (${callId})`);
g = await cow("cow-gauri");
ok(g.status === "URGENT" && g.confidence === "HIGH", `Gauri → ${g.status}, ${g.confidence} confidence`);
s = (await j("/api/state")).body;
ok(s.alerts.filter((a) => a.type === "CALVING_TROUBLE").length === 1, "exactly one alert for 3 readings (dedup)");
ok(s.alerts[0].reasons.some((x) => /Calving due in 5 days/.test(x)), `reasons: ${s.alerts[0].reasons.join(" | ")}`);

let c = await j(`/api/calls/${callId}`);
ok(c.body.status === "RINGING", "call is RINGING");
const a = await j(`/api/calls/${callId}/answer`, { method: "POST" });
// the call is in the vet's language (Telugu on the default farm); the labourer may answer in any language
ok(a.status === 200 && a.body.say[0].hi.includes("గౌరి"), `Gauri speaks in the vet's language: "${a.body.say[0].hi}"`);
const turn = async (text, source = "voice") => j(`/api/calls/${callId}/turn`, { method: "POST", body: { text, source, sttProvider: "smoke" } });
let t = await turn("हां, बार बार उठ बैठ रही है");
ok(t.body.parsed === "yes", `Q1 "हां, बार बार उठ बैठ रही है" → ${t.body.parsed} (${t.ms} ms)`);
t = await turn("hmm");
ok(t.body.parsed === "unclear" && /అవును లేదా కాదు/.test(t.body.say[0].hi), `unclear → asks again in simpler words (${t.ms} ms)`);
t = await turn("हां दिख रही है");
ok(t.body.parsed === "yes", `Q2 "हां दिख रही है" → ${t.body.parsed}`);
t = await turn("nahi hai");
ok(t.body.parsed === "no", `Q3 "nahi hai" → ${t.body.parsed}  (was YES in the original spec)`);
t = await turn("no", "button");
ok(t.body.parsed === "no" && t.body.done, `Q4 button नहीं → done; closing: "${t.body.say[0].roman.slice(0, 40)}…"`);
s = (await j("/api/state")).body;
const done = s.alerts[0].calls[0];
ok(done.status === "COMPLETED", "call COMPLETED");
ok(/ప్రసవ సమస్య/.test(done.summaryVetLang) && /వెంటనే/.test(done.summaryVetLang), "Telugu summary present");
console.log("\n" + done.summaryVetLang.split("\n").map((x) => "      " + x).join("\n"));
console.log("\n" + done.summaryEn.split("\n").map((x) => "      " + x).join("\n") + "\n");
ok(done.turns.length >= 10, `full Hindi transcript stored (${done.turns.length} turns)`);

console.log("\nsafety: 'pata nahi' escalates, never stored as NO");
await sim(null, "reset");
r = await sim("cow-gauri", "calving");
const call2 = r.body.ingestion.results.find((x) => x.callId)?.callId;
await j(`/api/calls/${call2}/answer`, { method: "POST" });
await j(`/api/calls/${call2}/turn`, { method: "POST", body: { text: "हाँ", source: "voice" } });
t = await j(`/api/calls/${call2}/turn`, { method: "POST", body: { text: "पता नहीं", source: "voice" } });
ok(t.body.parsed === "unknown" && t.body.done, `"पता नहीं" → ${t.body.parsed}, call ends, doctor called`);
s = (await j("/api/state")).body;
ok(/Water bag visible: Don't know/.test(s.alerts[0].calls[0].summaryEn), "summary says Don't know + examine on arrival");

console.log("\ncooldown: no second call within 30 min");
r = await sim("cow-gauri", "calving");
s = (await j("/api/state")).body;
ok(s.alerts[0].calls.length === 1, "still one call");

console.log("\ndecline → missed");
await sim(null, "reset");
r = await sim("cow-gauri", "calving");
const call3 = r.body.ingestion.results.find((x) => x.callId)?.callId;
await j(`/api/calls/${call3}/decline`, { method: "POST" });
s = (await j("/api/state")).body;
ok(s.alerts[0].calls[0].status === "MISSED" && /స్పందించలేదు/.test(s.alerts[0].calls[0].summaryVetLang), "MISSED, vet told in Telugu");

await sim(null, "reset");
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
