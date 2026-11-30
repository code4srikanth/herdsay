import { describe, expect, it } from "vitest";
import { evaluate, validateReading } from "../src/lib/alert-engine";
import { COWS, normalReading, scenarioReadings } from "../src/lib/herd";
import type { Sample } from "../src/lib/baseline";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const gauri = COWS[0];
const lakshmi = COWS[1];
const NOW = new Date("2026-11-28T09:37:00Z"); // 15:07 IST

const toSample = (r: ReturnType<typeof normalReading>): Sample => ({ ...r, timestamp: new Date(r.timestamp) });

function history(cow = gauri, now = NOW): Sample[] {
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  const out: Sample[] = [];
  for (let t = end - 7 * DAY; t <= end; t += HOUR) out.push(toSample(normalReading(cow, new Date(t))));
  return out;
}

/** Feed readings one by one like the ingestion endpoint does; return each decision. */
function feed(base: Sample[], incoming: Sample[], ctx: { calvingDueAt: Date | null; lastCallAt?: Date | null }) {
  const all = [...base];
  return incoming.map((s) => {
    all.push(s);
    return evaluate({ readings: all, calvingDueAt: ctx.calvingDueAt, lastCallAt: ctx.lastCallAt ?? null, now: NOW });
  });
}

const due5 = new Date(NOW.getTime() + 5 * DAY);

describe("alert engine", () => {
  it("normal readings → NORMAL, no alert", () => {
    const d = feed(history(), [toSample(normalReading(gauri, NOW))], { calvingDueAt: due5 });
    expect(d[0].status).toBe("NORMAL");
    expect(d[0].alert).toBeNull();
    expect(d[0].shouldCall).toBe(false);
  });

  it("calving trouble → URGENT + call, HIGH confidence, human reasons", () => {
    const d = feed(history(), scenarioReadings(gauri, "calving", NOW).map(toSample), { calvingDueAt: due5 });
    const first = d[0];
    expect(first.status).toBe("URGENT");
    expect(first.alert?.type).toBe("CALVING_TROUBLE");
    expect(first.alert?.tier).toBe("URGENT");
    expect(first.alert?.confidence).toBe("HIGH");
    expect(first.shouldCall).toBe(true);
    expect(first.alert?.reasons.join(" | ")).toMatch(/Activity .*× her normal/);
    expect(first.alert?.reasons.join(" | ")).toMatch(/Rumination \d+% below her normal/);
    expect(first.alert?.reasons).toContain("Calving due in 5 days (vet-confirmed)");
  });

  it("same pattern without a confirmed calving date → WATCH, never calls", () => {
    const d = feed(history(lakshmi), scenarioReadings(lakshmi, "calving", NOW).map(toSample), { calvingDueAt: null });
    expect(d[0].status).toBe("WATCH");
    expect(d[0].alert?.type).toBe("ABNORMAL_BEHAVIOUR");
    expect(d.every((x) => !x.shouldCall)).toBe(true);
  });

  it("collar removed → CHECK_COLLAR after 3 flat readings, never calls", () => {
    const d = feed(history(), scenarioReadings(gauri, "collar_removed", NOW).map(toSample), { calvingDueAt: due5 });
    expect(d[0].status).toBe("NORMAL");
    expect(d[1].status).toBe("NORMAL");
    expect(d[2].status).toBe("CHECK_COLLAR");
    expect(d[2].alert?.type).toBe("COLLAR_ISSUE");
    expect(d.every((x) => !x.shouldCall)).toBe(true);
  });

  it("single mild blip → stays NORMAL, no call (even for a pregnant cow)", () => {
    const d = feed(history(), scenarioReadings(gauri, "blip", NOW).map(toSample), { calvingDueAt: due5 });
    expect(d[0].debug.abnormal.length).toBeLessThanOrEqual(1);
    expect(d[0].status).toBe("NORMAL");
    expect(d[0].shouldCall).toBe(false);
  });

  it("one signal abnormal for 3 readings in a row → WATCH (persistent)", () => {
    const blips = [2, 1, 0].map((m) => {
      const t = new Date(NOW.getTime() - m * 60_000);
      const r = toSample(normalReading(gauri, t));
      return { ...r, ruminationMin: Math.round(r.ruminationMin * 0.6) };
    });
    const d = feed(history(), blips, { calvingDueAt: null });
    expect(d[2].debug.persistent).toContain("ruminationMin");
    expect(d[2].status).toBe("WATCH");
    expect(d[2].shouldCall).toBe(false);
  });

  it("cooldown: no second call within 30 minutes", () => {
    const d = feed(history(), scenarioReadings(gauri, "calving", NOW).map(toSample), {
      calvingDueAt: due5,
      lastCallAt: new Date(NOW.getTime() - 10 * 60_000),
    });
    expect(d[0].status).toBe("URGENT");
    expect(d[0].shouldCall).toBe(false);
  });

  it("low battery / weak signal → LOW confidence", () => {
    const rs = scenarioReadings(gauri, "calving", NOW).map((r) => toSample({ ...r, battery: 10 }));
    const d = feed(history(), rs, { calvingDueAt: due5 });
    expect(d[0].alert?.confidence).toBe("LOW");
    expect(d[0].alert?.reasons.join(" ")).toMatch(/less reliable/);
  });
});

describe("reading validation", () => {
  const ok = { collarId: "HS-C-001", timestamp: NOW.toISOString(), activity: 50, ruminationMin: 30, lyingMin: 30, battery: 90, signal: 90 };
  it("accepts a valid reading", () => expect(validateReading(ok, NOW).ok).toBe(true));
  it("rejects future timestamps", () =>
    expect(validateReading({ ...ok, timestamp: new Date(NOW.getTime() + HOUR).toISOString() }, NOW).ok).toBe(false));
  it("rejects out-of-range values", () => {
    expect(validateReading({ ...ok, activity: -1 }, NOW).ok).toBe(false);
    expect(validateReading({ ...ok, ruminationMin: 61 }, NOW).ok).toBe(false);
    expect(validateReading({ ...ok, battery: 101 }, NOW).ok).toBe(false);
    expect(validateReading({ ...ok, signal: -5 }, NOW).ok).toBe(false);
    expect(validateReading({ ...ok, activity: "50" }, NOW).ok).toBe(false);
  });
  // Duplicate rejection is enforced by the DB unique key (collarId, timestamp) and
  // covered by the HTTP smoke test (scripts/smoke.mjs).
});
