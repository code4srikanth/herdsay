// Per-cow baseline: for the same hour of day (IST) over the previous 7 days,
// mean and standard deviation of each signal.

export type Sample = {
  timestamp: Date;
  activity: number;
  ruminationMin: number;
  lyingMin: number;
  battery: number;
  signal: number;
};

export type SignalKey = "activity" | "ruminationMin" | "lyingMin";
export const SIGNALS: SignalKey[] = ["activity", "ruminationMin", "lyingMin"];

export type Stat = { mean: number; std: number; n: number };
export type Baseline = Record<SignalKey, Stat>;

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MIN = 330;

/** Hour of day in India Standard Time (0–23). */
export function istHour(d: Date): number {
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes() + IST_OFFSET_MIN;
  return Math.floor(minutes / 60) % 24;
}

export function isFlat(s: Pick<Sample, "activity" | "ruminationMin">): boolean {
  return s.activity === 0 && s.ruminationMin === 0;
}

/**
 * @param history readings of this cow (any order). Only those in the 7 days before `at`
 *                and at the same IST hour are used. Flat (collar-off) readings are ignored.
 */
export function computeBaseline(history: Sample[], at: Date, days = 7): Baseline | null {
  const hour = istHour(at);
  const from = at.getTime() - days * DAY_MS;
  const pool = history.filter((s) => {
    const t = s.timestamp.getTime();
    return t >= from && t < at.getTime() - 30 * 60 * 1000 && istHour(s.timestamp) === hour && !isFlat(s);
  });
  if (pool.length < 3) return null;

  const stat = (key: SignalKey): Stat => {
    const xs = pool.map((s) => s[key]);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1);
    // Floor the std so a very regular cow doesn't turn tiny noise into huge z-scores.
    const std = Math.max(Math.sqrt(variance), 0.08 * Math.abs(mean), 2);
    return { mean, std, n: xs.length };
  };
  return { activity: stat("activity"), ruminationMin: stat("ruminationMin"), lyingMin: stat("lyingMin") };
}

export function zScores(s: Sample, b: Baseline): Record<SignalKey, number> {
  return {
    activity: (s.activity - b.activity.mean) / b.activity.std,
    ruminationMin: (s.ruminationMin - b.ruminationMin.mean) / b.ruminationMin.std,
    lyingMin: (s.lyingMin - b.lyingMin.mean) / b.lyingMin.std,
  };
}
