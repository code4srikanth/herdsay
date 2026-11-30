// One cow, live: her last 24 h of collar data, her own normal for every hour, how far
// the latest reading is from that normal, and everything Herdsay did about it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { computeBaseline, isFlat, zScores, SIGNALS } from "@/lib/baseline";
import { LANGUAGE_NAMES } from "@/lib/herd";
import { currentFarm } from "@/lib/farm";
import { collarLabel } from "@/lib/seed";
import { scriptFor } from "@/lib/conversation/engine";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const now = new Date();
  const farmId = await currentFarm();
  const cow = await prisma.cow.findFirst({
    where: { id: params.id, farmId },
    include: {
      labourer: true,
      history: { orderBy: { date: "desc" } },
      alerts: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { calls: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, createdAt: true, summaryEn: true, summaryVetLang: true, initiatedBy: true } } },
      },
    },
  });
  if (!cow) return NextResponse.json({ error: "unknown cow" }, { status: 404 });

  const all = await prisma.reading.findMany({
    where: { cowId: cow.id, timestamp: { gte: new Date(now.getTime() - 8 * DAY) } },
    orderBy: { timestamp: "asc" },
  });

  // Chart series: hourly points for the last 24 h, every point for the last hour.
  const from = now.getTime() - DAY;
  const seenHour = new Set<number>();
  const series = all
    .filter((r) => {
      const t = r.timestamp.getTime();
      if (t < from) return false;
      if (t >= now.getTime() - HOUR) return true;
      const h = Math.floor(t / HOUR);
      if (seenHour.has(h)) return false;
      seenHour.add(h);
      return true;
    })
    .map((r) => ({
      t: r.timestamp.toISOString(),
      activity: r.activity,
      ruminationMin: r.ruminationMin,
      lyingMin: r.lyingMin,
      battery: r.battery,
      signal: r.signal,
      flat: isFlat(r),
    }));

  // Her normal (mean ± std) for each hour of the last 24 h.
  const band = [];
  for (let t = Math.floor(from / HOUR) * HOUR; t <= now.getTime() + HOUR; t += HOUR) {
    const at = new Date(t);
    const b = computeBaseline(all, at);
    if (b) band.push({ t: at.toISOString(), ...Object.fromEntries(SIGNALS.map((k) => [k, { mean: b[k].mean, std: b[k].std }])) });
  }

  const latest = all[all.length - 1] ?? null;
  const baseNow = latest ? computeBaseline(all.slice(0, -1), latest.timestamp) : null;
  const z = latest && baseNow && !isFlat(latest) ? zScores(latest, baseNow) : null;
  const calving = cow.history.find((h) => h.type === "EXPECTED_CALVING" && h.confirmedByVet);

  return NextResponse.json({
    now: now.toISOString(),
    cow: {
      id: cow.id,
      name: cow.name,
      breed: cow.breed,
      ageYears: cow.ageYears,
      parity: cow.parity,
      collarId: collarLabel(cow.collarId),
      colour: cow.colour,
      photoUrl: cow.photoUrl,
      nameLocal: cow.nameLocal,
      status: cow.status,
      lastSeenAt: cow.lastSeenAt?.toISOString() ?? null,
      calvingDueDays: calving ? Math.round((calving.date.getTime() - now.getTime()) / DAY) : null,
      labourer: {
        id: cow.labourer.id,
        nameLocal: cow.labourer.nameLocal,
        voice: !!scriptFor(cow.labourer.language),
        name: cow.labourer.name,
        phone: cow.labourer.phone,
        language: cow.labourer.language,
        languageName: LANGUAGE_NAMES[cow.labourer.language] ?? null,
        homeState: cow.labourer.homeState,
      },
    },
    latest: latest
      ? {
          t: latest.timestamp.toISOString(),
          activity: latest.activity,
          ruminationMin: latest.ruminationMin,
          lyingMin: latest.lyingMin,
          battery: latest.battery,
          signal: latest.signal,
          flat: isFlat(latest),
        }
      : null,
    normal: baseNow ? Object.fromEntries(SIGNALS.map((k) => [k, { mean: baseNow[k].mean, std: baseNow[k].std, n: baseNow[k].n }])) : null,
    z,
    series,
    band,
    history: cow.history.map((h) => ({ id: h.id, type: h.type, date: h.date.toISOString(), details: h.details, confirmedByVet: h.confirmedByVet })),
    alerts: cow.alerts.map((a) => ({
      id: a.id,
      tier: a.tier,
      type: a.type,
      reasons: a.reasons as string[],
      confidence: a.confidence,
      createdAt: a.createdAt.toISOString(),
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      calls: a.calls.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    })),
  });
}

export type CowDetail = {
  now: string;
  cow: {
    id: string; name: string; breed: string; ageYears: number; parity: number; collarId: string;
    colour: string; photoUrl: string | null; nameLocal: string | null;
    status: "NORMAL" | "WATCH" | "URGENT" | "CHECK_COLLAR"; lastSeenAt: string | null; calvingDueDays: number | null;
    labourer: { id: string; nameLocal: string | null; voice: boolean; name: string; phone: string; language: string; languageName: { native: string; en: string } | null; homeState: string };
  };
  latest: null | { t: string; activity: number; ruminationMin: number; lyingMin: number; battery: number; signal: number; flat: boolean };
  normal: null | Record<"activity" | "ruminationMin" | "lyingMin", { mean: number; std: number; n: number }>;
  z: null | Record<"activity" | "ruminationMin" | "lyingMin", number>;
  series: { t: string; activity: number; ruminationMin: number; lyingMin: number; battery: number; signal: number; flat: boolean }[];
  band: ({ t: string } & Record<"activity" | "ruminationMin" | "lyingMin", { mean: number; std: number }>)[];
  history: { id: string; type: string; date: string; details: string; confirmedByVet: boolean }[];
  alerts: {
    id: string; tier: string; type: string; reasons: string[]; confidence: string; createdAt: string; resolvedAt: string | null;
    calls: { id: string; status: string; createdAt: string; summaryEn: string | null; summaryVetLang: string | null; initiatedBy: string }[];
  }[];
};

/** Edit what changes Herdsay's decision: the vet-confirmed calving date, and who looks after her. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const farmId = await currentFarm();
  const cow = await prisma.cow.findFirst({ where: { id: params.id, farmId } });
  if (!cow) return NextResponse.json({ error: "unknown cow" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { calvingDueDays?: number | null; labourerId?: string };

  if ("calvingDueDays" in b) {
    await prisma.historyEntry.deleteMany({ where: { cowId: cow.id, type: "EXPECTED_CALVING" } });
    if (b.calvingDueDays !== null && b.calvingDueDays !== undefined) {
      const d = Math.round(Number(b.calvingDueDays));
      if (!(d >= -2 && d <= 300)) return NextResponse.json({ error: "calving due must be −2 to 300 days" }, { status: 400 });
      await prisma.historyEntry.create({
        data: { id: `h-${cow.id}-calving-${Date.now().toString(36)}`, cowId: cow.id, type: "EXPECTED_CALVING", date: new Date(Date.now() + d * DAY), details: "Expected calving", confirmedByVet: true },
      });
    }
  }
  if (b.labourerId) {
    const l = await prisma.labourer.findFirst({ where: { id: b.labourerId, farmId } });
    if (!l) return NextResponse.json({ error: "unknown labourer" }, { status: 400 });
    await prisma.cow.update({ where: { id: cow.id }, data: { labourerId: l.id } });
  }
  emit({ kind: "cow", farmId, cowId: cow.id });
  return NextResponse.json({ ok: true });
}
