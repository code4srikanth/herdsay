// The demo world: ONE dairy farm near Shamshabad (Telangana), one vet, four cows,
// four labourers — three of them migrants who don't speak Telugu. That is the real
// language gap Herdsay bridges, and it keeps the story true.

import { istHour } from "./baseline";

export const FARM = {
  id: "farm-shamshabad",
  name: "Shamshabad Dairy",
  village: "Shamshabad",
  district: "Ranga Reddy",
  state: "Telangana",
};

export const VET = { id: "vet-srinivas", name: "Dr. Srinivas Reddy", language: "te" };

export const LABOURERS = [
  { id: "lab-ramu", name: "Ramu", nameLocal: "रामू", phone: "+91 90000 00001", language: "hi", homeState: "Bihar" },
  { id: "lab-bikash", name: "Bikash", nameLocal: "ବିକାଶ", phone: "+91 90000 00002", language: "or", homeState: "Odisha" },
  { id: "lab-sujoy", name: "Sujoy", nameLocal: "সুজয়", phone: "+91 90000 00003", language: "bn", homeState: "West Bengal" },
  { id: "lab-suresh", name: "Suresh", nameLocal: "సురేష్", phone: "+91 90000 00004", language: "te", homeState: "Telangana" },
];

export type CowSeed = {
  id: string;
  name: string;
  breed: string;
  ageYears: number;
  parity: number;
  collarId: string;
  labourerId: string;
  scale: number; // per-cow activity scale, so cows are not identical
  colour: string; // collar colour
  photoUrl: string | null;
  nameLocal: string; // as the labourer says it
};

export const COWS: CowSeed[] = [
  { id: "cow-gauri", name: "Gauri", nameLocal: "गौरी", breed: "HF cross", ageYears: 5, parity: 2, collarId: "HS-C-001", labourerId: "lab-ramu", scale: 1.0, colour: "#1E88FF", photoUrl: "/images/cow-gauri.webp" },
  { id: "cow-lakshmi", name: "Lakshmi", nameLocal: "ଲକ୍ଷ୍ମୀ", breed: "Gir", ageYears: 6, parity: 3, collarId: "HS-C-002", labourerId: "lab-bikash", scale: 1.1, colour: "#F28C28", photoUrl: "/images/cow-lakshmi.webp" },
  { id: "cow-nandini", name: "Nandini", nameLocal: "নন্দিনী", breed: "Sahiwal", ageYears: 4, parity: 1, collarId: "HS-C-003", labourerId: "lab-sujoy", scale: 0.95, colour: "#E0409A", photoUrl: "/images/cow-nandini.webp" },
  { id: "cow-kamdhenu", name: "Kamdhenu", nameLocal: "కామధేను", breed: "Murrah buffalo", ageYears: 7, parity: 4, collarId: "HS-C-004", labourerId: "lab-suresh", scale: 0.85, colour: "#14A3A3", photoUrl: "/images/cow-kamdhenu.webp" },
];

/** Collar colours a cow can be given. Never red, amber or green: those mean status. */
export const COLLAR_COLOURS = ["#1E88FF", "#F28C28", "#E0409A", "#14A3A3", "#9B6BFF", "#E8E2D4", "#7C8DA6", "#A0704C"];

export const LANGUAGE_NAMES: Record<string, { native: string; en: string }> = {
  hi: { native: "हिन्दी", en: "Hindi" },
  or: { native: "ଓଡ଼ିଆ", en: "Odia" },
  bn: { native: "বাংলা", en: "Bengali" },
  te: { native: "తెలుగు", en: "Telugu" },
  en: { native: "English", en: "English" },
};

const gauss = (x: number, mu: number, sigma: number) => Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma));

/** Expected (noise-free) values for a cow at a given time: natural daily rhythm. */
export function expected(cow: Pick<CowSeed, "scale">, at: Date) {
  const h = istHour(at);
  const activity = cow.scale * (35 + 95 * gauss(h, 7, 1.6) + 85 * gauss(h, 18, 1.6) + 25 * gauss(h, 12.5, 3));
  const ruminationMin = 32 + 9 * Math.cos((2 * Math.PI * (h - 2)) / 24); // more chewing at night
  const lyingMin = 30 + 12 * Math.cos((2 * Math.PI * (h - 1)) / 24); // more lying at night
  return { activity, ruminationMin, lyingMin };
}

/** Deterministic pseudo-random in [0,1) from a string — seeding stays idempotent. */
function rand(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const clampMin = (v: number) => Math.max(0, Math.min(60, Math.round(v)));

/** A normal reading with small noise (±6%). */
export type SimCow = Pick<CowSeed, "id" | "collarId" | "scale">;

/** Simulation profile for any cow in the DB: seeded cows keep their scale, new ones get a stable one. */
export function simCow(c: { id: string; collarId: string; activityScale?: number }): SimCow {
  return { id: c.id, collarId: c.collarId, scale: c.activityScale ?? 1 };
}

export function randomScale(key: string) {
  return Math.round((0.85 + rand(key) * 0.3) * 100) / 100;
}

export function normalReading(cow: SimCow, at: Date) {
  const e = expected(cow, at);
  const k = `${cow.id}|${at.toISOString()}`;
  const n = (s: string) => 1 + (rand(k + s) - 0.5) * 0.12;
  return {
    collarId: cow.collarId,
    timestamp: at.toISOString(),
    activity: Math.max(0, Math.round(e.activity * n("a"))),
    ruminationMin: clampMin(e.ruminationMin * n("r")),
    lyingMin: clampMin(e.lyingMin * n("l")),
    battery: 80 + Math.floor(rand(k + "b") * 18),
    signal: 70 + Math.floor(rand(k + "s") * 28),
  };
}

export type Scenario = "calving" | "collar_removed" | "blip";

/** Readings a collar would send for a scenario, ending at `now`, one minute apart. */
export function scenarioReadings(cow: SimCow, scenario: Scenario, now: Date, after?: Date | null) {
  // one minute apart, ending now — but always after the newest stored reading, so a
  // heartbeat reading can never land in the middle of the pattern
  const start = Math.max(now.getTime() - 2 * 60 * 1000, (after?.getTime() ?? 0) + 1000);
  const step = (n: number) => (n > 1 ? Math.max(1, Math.floor((now.getTime() - start) / (n - 1))) : 0);
  const at = (i: number, n: number) => new Date(n === 1 ? now.getTime() : start + i * step(n));
  if (scenario === "blip") {
    const t = at(0, 1);
    const e = expected(cow, t);
    const base = normalReading(cow, t);
    return [{ ...base, ruminationMin: clampMin(e.ruminationMin * 0.72) }]; // one signal, once, mildly off
  }
  const n = 3;
  return Array.from({ length: n }, (_, i) => {
    const t = at(i, n);
    const e = expected(cow, t);
    const base = normalReading(cow, t);
    if (scenario === "collar_removed") return { ...base, activity: 0, ruminationMin: 0, lyingMin: 0 };
    // calving trouble: restless (very active, up and down), stops chewing
    return {
      ...base,
      activity: Math.round(e.activity * (2.8 + i * 0.1)),
      ruminationMin: clampMin(e.ruminationMin * (0.38 - i * 0.03)),
      lyingMin: clampMin(e.lyingMin * 0.55),
    };
  });
}
