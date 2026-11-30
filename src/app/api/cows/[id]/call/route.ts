// The vet asks Herdsay to call. Same call as Herdsay's own: the cow phones her labourer in
// his language, he answers by voice, the vet gets the answers in theirs.
// Calving due within 7 days → calving questions; otherwise a short health check.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentFarm } from "@/lib/farm";
import { initialState, scriptFor, type ScriptKind } from "@/lib/conversation/engine";
import { emit } from "@/lib/events";
import { LANGUAGE_NAMES } from "@/lib/herd";

export const dynamic = "force-dynamic";

const DAY = 24 * 60 * 60 * 1000;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const farmId = await currentFarm();
  const cow = await prisma.cow.findFirst({
    where: { id: params.id, farmId },
    include: { labourer: true, history: { where: { type: "EXPECTED_CALVING", confirmedByVet: true }, orderBy: { date: "desc" }, take: 1 } },
  });
  if (!cow) return NextResponse.json({ error: "unknown cow" }, { status: 404 });
  const vet = await prisma.vet.findFirst({ where: { farmId } });

  const active = await prisma.call.findFirst({ where: { cowId: cow.id, status: { in: ["RINGING", "IN_PROGRESS"] } } });
  if (active) return NextResponse.json({ ok: true, callId: active.id, already: true });

  const due = cow.history[0]?.date;
  const days = due ? (due.getTime() - Date.now()) / DAY : null;
  const kind: ScriptKind = days !== null && days <= 7 && days >= -2 ? "calving" : "check";
  const callLanguage = vet?.language ?? "hi";
  const script = scriptFor(callLanguage, kind);
  if (!script) {
    const lang = LANGUAGE_NAMES[cow.labourer.language]?.en ?? cow.labourer.language;
    return NextResponse.json(
      { error: `No ${lang} voice script yet. Phone ${cow.labourer.name} directly: ${cow.labourer.phone}`, phone: cow.labourer.phone },
      { status: 409 },
    );
  }

  // attach the call to her open problem, or open one that says the vet asked
  let alert = await prisma.alert.findFirst({ where: { cowId: cow.id, resolvedAt: null, type: { not: "COLLAR_ISSUE" } }, orderBy: { createdAt: "desc" } });
  if (!alert) {
    alert = await prisma.alert.create({
      data: {
        cowId: cow.id,
        tier: "WATCH",
        type: "VET_CHECK",
        reasons: [`${vet?.name ?? "The vet"} asked ${cow.labourer.name} to check her`],
        confidence: "HIGH",
      },
    });
  }

  const call = await prisma.call.create({
    data: {
      alertId: alert.id,
      cowId: cow.id,
      labourerId: cow.labourerId,
      language: callLanguage,
      script,
      state: initialState(kind, callLanguage),
      initiatedBy: "vet",
    },
  });
  emit({ kind: "call", farmId, callId: call.id, status: "RINGING" });
  void import("@/lib/agentCall").then((m) => m.makeBrief(call.id)).catch(() => {});
  return NextResponse.json({ ok: true, callId: call.id, script: kind });
}
