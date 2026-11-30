// Alert engine. Pure: takes readings + context, returns a decision. The DB wrapper is
// in lib/ingest.ts. Unit tests: tests/alert-engine.test.ts.

import { computeBaseline, isFlat, SIGNALS, zScores, type Sample, type SignalKey } from "./baseline";

export const Z_LIMIT = 2.0;
export const PERSIST_READINGS = 3;
export const FLAT_READINGS = 3;
export const CALL_COOLDOWN_MIN = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RawReading = {
  collarId: unknown;
  timestamp: unknown;
  activity: unknown;
  ruminationMin: unknown;
  lyingMin: unknown;
  battery: unknown;
  signal: unknown;
};

export type ValidReading = Sample & { collarId: string };

export function validateReading(r: RawReading, now: Date): { ok: true; reading: ValidReading } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const int = (v: unknown, name: string): number => {
    if (typeof v !== "number" || !Number.isInteger(v)) {
      errors.push(`${name} must be an integer`);
      return NaN;
    }
    return v;
  };
  if (typeof r.collarId !== "string" || !r.collarId) errors.push("collarId is required");
  const ts = typeof r.timestamp === "string" || typeof r.timestamp === "number" ? new Date(r.timestamp) : null;
  if (!ts || Number.isNaN(ts.getTime())) errors.push("timestamp must be an ISO date");
  else if (ts.getTime() > now.getTime() + 2 * 60 * 1000) errors.push("timestamp is in the future");

  const activity = int(r.activity, "activity");
  const ruminationMin = int(r.ruminationMin, "ruminationMin");
  const lyingMin = int(r.lyingMin, "lyingMin");
  const battery = int(r.battery, "battery");
  const signal = int(r.signal, "signal");

  if (activity < 0) errors.push("activity must be ≥ 0");
  if (ruminationMin < 0 || ruminationMin > 60) errors.push("ruminationMin must be 0–60");
  if (lyingMin < 0 || lyingMin > 60) errors.push("lyingMin must be 0–60");
  if (battery < 0 || battery > 100) errors.push("battery must be 0–100");
  if (signal < 0 || signal > 100) errors.push("signal must be 0–100");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    reading: { collarId: r.collarId as string, timestamp: ts!, activity, ruminationMin, lyingMin, battery, signal },
  };
}

export function isLowQuality(s: Pick<Sample, "battery" | "signal">): boolean {
  return s.battery < 15 || s.signal < 20;
}

export type Decision = {
  status: "NORMAL" | "WATCH" | "URGENT" | "CHECK_COLLAR";
  alert: null | {
    tier: "WATCH" | "URGENT";
    type: "CALVING_TROUBLE" | "COLLAR_ISSUE" | "ABNORMAL_BEHAVIOUR";
    reasons: string[];
    confidence: "HIGH" | "LOW";
  };
  shouldCall: boolean;
  debug: { z?: Record<SignalKey, number>; abnormal: SignalKey[]; persistent: SignalKey[] };
};

export type EvalInput = {
  /** All readings of this cow, oldest → newest, INCLUDING the newest one being evaluated. */
  readings: Sample[];
  /** Vet-confirmed EXPECTED_CALVING date, if any. */
  calvingDueAt: Date | null;
  /** Last call made for this cow (for cooldown). */
  lastCallAt: Date | null;
  now: Date;
};

const LABEL: Record<SignalKey, string> = { activity: "Activity", ruminationMin: "Rumination", lyingMin: "Lying time" };

function describe(key: SignalKey, value: number, mean: number): string {
  if (mean <= 0) return `${LABEL[key]} unusual for this hour`;
  const ratio = value / mean;
  if (ratio >= 1.5) return `${LABEL[key]} ${ratio.toFixed(1)}× her normal for this hour`;
  if (ratio > 1) return `${LABEL[key]} ${Math.round((ratio - 1) * 100)}% above her normal for this hour`;
  return `${LABEL[key]} ${Math.round((1 - ratio) * 100)}% below her normal for this hour`;
}

export function evaluate(input: EvalInput): Decision {
  const { readings, now } = input;
  const latest = readings[readings.length - 1];
  const none: Decision = { status: "NORMAL", alert: null, shouldCall: false, debug: { abnormal: [], persistent: [] } };
  if (!latest) return none;

  // 1. Data quality: collar removed / dead → never call.
  const tail = readings.slice(-FLAT_READINGS);
  if (tail.length === FLAT_READINGS && tail.every(isFlat)) {
    return {
      status: "CHECK_COLLAR",
      alert: {
        tier: "WATCH",
        type: "COLLAR_ISSUE",
        reasons: [`No movement and no chewing for ${FLAT_READINGS} readings in a row — collar may be off or broken`],
        confidence: "HIGH",
      },
      shouldCall: false,
      debug: { abnormal: [], persistent: [] },
    };
  }
  if (isFlat(latest)) return none; // one flat reading alone: wait for more data

  // 2. Baseline + z-scores for the latest reading.
  const history = readings.slice(0, -1);
  const base = computeBaseline(history, latest.timestamp);
  if (!base) return none;
  const z = zScores(latest, base);
  const abnormal = SIGNALS.filter((k) => Math.abs(z[k]) > Z_LIMIT);

  // 3. Persistence: the same signal abnormal (same direction) for the last N readings.
  const recent = readings.slice(-PERSIST_READINGS);
  const persistent: SignalKey[] = [];
  if (recent.length === PERSIST_READINGS) {
    for (const k of SIGNALS) {
      const dirs = recent.map((s, i) => {
        const b = computeBaseline(readings.slice(0, readings.length - PERSIST_READINGS + i), s.timestamp);
        if (!b) return 0;
        const zz = zScores(s, b)[k];
        return Math.abs(zz) > Z_LIMIT ? Math.sign(zz) : 0;
      });
      if (dirs.every((d) => d !== 0 && d === dirs[0])) persistent.push(k);
    }
  }

  const fire = abnormal.length >= 2 || persistent.length >= 1;
  const debug = { z, abnormal, persistent };
  if (!fire) return { ...none, debug };

  const reasons = Array.from(new Set([...abnormal, ...persistent])).map((k) => describe(k, latest[k], base[k].mean));
  const lowQuality = recent.some(isLowQuality);
  if (lowQuality) reasons.push("Weak collar signal or low battery — readings less reliable");

  // 4. Calving context (vet-confirmed date within the next 7 days, or up to 2 days overdue).
  const due = input.calvingDueAt;
  const daysToDue = due ? (due.getTime() - now.getTime()) / DAY_MS : null;
  const calvingSoon = daysToDue !== null && daysToDue <= 7 && daysToDue >= -2;
  const calvingPattern = z.activity > Z_LIMIT && z.ruminationMin < -Z_LIMIT;

  // High only when several signals agree AND the data is good. No fake percentages.
  const confidence: "HIGH" | "LOW" = abnormal.length >= 2 && !lowQuality ? "HIGH" : "LOW";

  if (calvingSoon && calvingPattern) {
    const d = Math.round(daysToDue!);
    reasons.push(
      d > 0 ? `Calving due in ${d} day${d === 1 ? "" : "s"} (vet-confirmed)` : `Calving due date reached (vet-confirmed)`,
    );
    const cooled =
      !input.lastCallAt || now.getTime() - input.lastCallAt.getTime() >= CALL_COOLDOWN_MIN * 60 * 1000;
    return {
      status: "URGENT",
      alert: { tier: "URGENT", type: "CALVING_TROUBLE", reasons, confidence },
      shouldCall: cooled,
      debug,
    };
  }

  // Otherwise: Watch. The vet decides; Herdsay never calls on its own.
  return {
    status: "WATCH",
    alert: { tier: "WATCH", type: "ABNORMAL_BEHAVIOUR", reasons, confidence },
    shouldCall: false,
    debug,
  };
}
