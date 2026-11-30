// "You are the collar." The judge picks what the cow is doing; this builds the readings her
// collar would send and POSTs them to the real ingestion endpoint, exactly like hardware.
// The engine — not the button — decides what happens, and we say why in one sentence.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { LANGUAGE_NAMES, normalReading, scenarioReadings, simCow } from "@/lib/herd";
import { currentFarm } from "@/lib/farm";
import { scriptFor } from "@/lib/conversation/engine";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

const PATTERNS = ["restless", "collar_off", "odd", "normal"] as const;
type Pattern = (typeof PATTERNS)[number];
type Result = { status: "stored" | "rejected"; cowStatus?: string; alertId?: string; callId?: string; reasons?: string[] };

const DAY = 24 * 60 * 60 * 1000;

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const farmId = await currentFarm();
  const { pattern } = (await req.json().catch(() => ({}))) as { pattern?: Pattern };
  if (!pattern || !PATTERNS.includes(pattern)) return NextResponse.json({ error: `pattern must be one of ${PATTERNS.join(", ")}` }, { status: 400 });

  const cow = await prisma.cow.findFirst({
    where: { id: params.id, farmId },
    include: { labourer: true, history: { where: { type: "EXPECTED_CALVING", confirmedByVet: true }, orderBy: { date: "desc" }, take: 1 } },
  });
  if (!cow) return NextResponse.json({ error: "unknown cow" }, { status: 404 });
  const vet = await prisma.vet.findFirst({ where: { farmId } });
  const sim = simCow(cow);
  const now = new Date();
  const lab = cow.labourer.name;
  const lang = LANGUAGE_NAMES[cow.labourer.language];
  const she = cow.name;

  let closed = 0;
  if (pattern === "normal") {
    // the labourer checked: she's fine / collar strapped back on → close her open problems
    const r = await prisma.alert.updateMany({ where: { cowId: cow.id, resolvedAt: null }, data: { resolvedAt: now } });
    closed = r.count;
  }

  const newest = await prisma.reading.findFirst({ where: { cowId: cow.id }, orderBy: { timestamp: "desc" }, select: { timestamp: true } });
  const readings =
    pattern === "normal"
      ? [normalReading(sim, now)]
      : scenarioReadings(sim, pattern === "restless" ? "calving" : pattern === "collar_off" ? "collar_removed" : "blip", now, newest?.timestamp);

  const port = process.env.PORT || "3000";
  const res = await fetch(`http://127.0.0.1:${port}/api/collar/readings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ readings }),
  });
  const body = (await res.json().catch(() => ({}))) as { results?: Result[] } & Result;
  const results: Result[] = body.results ?? [body];
  const last = [...results].reverse().find((r) => r.status === "stored");
  const callId = results.find((r) => r.callId)?.callId;
  const reasons = last?.reasons ?? [];

  const dueAt = cow.history[0]?.date;
  const dueDays = dueAt ? Math.round((dueAt.getTime() - now.getTime()) / DAY) : null;
  const dueSoon = dueDays !== null && dueDays <= 7 && dueDays >= -2;

  let tone: "call" | "held" | "calm" = "held";
  let explain: string;
  const status = last?.cowStatus;
  if (!last) {
    explain = "The collar's readings were rejected.";
  } else if (pattern === "normal") {
    tone = "calm";
    explain = closed ? `${she} is back to normal. Herdsay closed ${closed === 1 ? "her open alert" : `${closed} open alerts`}.` : `${she} is normal. Nothing to do.`;
  } else if (callId) {
    tone = "call";
    const how = cow.labourer.language === "hi" ? `in ${lang?.native}` : `(${she} asks in हिन्दी, he can answer in ${lang?.native ?? "his language"})`;
    explain = `Calling ${lab} ${how}: ${reasons.slice(0, 2).join(", ").toLowerCase()}${dueSoon ? `, and calving is due ${dueDays! > 0 ? `in ${dueDays} day${dueDays === 1 ? "" : "s"}` : "now"}` : ""}.`;
  } else if (status === "CHECK_COLLAR") {
    explain = `Not calling ${lab}: this is a collar problem, not a cow problem. ${vet?.name ?? "The vet"} is asked to check her collar.`;
  } else if (status === "URGENT") {
    if (!scriptFor(cow.labourer.language)) {
      explain = `Urgent, but Herdsay has no ${lang?.en ?? cow.labourer.language} voice script yet, so ${vet?.name ?? "the vet"} is told to phone ${lab} directly.`;
    } else {
      explain = `Still urgent, but ${lab} was already called about this a moment ago. Herdsay won't ring him again for the same problem.`;
    }
  } else if (status === "WATCH") {
    explain = `Not calling ${lab}: ${(reasons[0] ?? "unusual behaviour").toLowerCase()}, but ${she} ${dueDays === null ? "isn't pregnant" : dueDays > 7 ? `isn't due for ${dueDays} days` : "has no calving signs"}. ${vet?.name ?? "The vet"} decides.`;
  } else {
    tone = "held";
    explain = `No alert: one odd reading isn't a pattern. Herdsay waits to see it ${3} times in a row.`;
    // log the decision not to alarm, so the vet can see what was held back
    await prisma.alert.create({
      data: {
        cowId: cow.id,
        tier: "WATCH",
        type: "SINGLE_READING",
        reasons: ["One odd reading: rumination dipped once", "Not a pattern yet, so nobody was disturbed"],
        confidence: "LOW",
        resolvedAt: now,
      },
    });
    emit({ kind: "cow", farmId, cowId: cow.id });
  }

  return NextResponse.json({
    ok: res.ok,
    pattern,
    sent: readings.length,
    endpoint: "POST /api/collar/readings",
    readings,
    callId: callId ?? null,
    status: status ?? null,
    tone,
    explain,
  });
}
