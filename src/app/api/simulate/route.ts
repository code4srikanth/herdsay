// Scenario simulator: builds the readings a collar would send and POSTs them to the
// real ingestion endpoint over HTTP, exactly like hardware would.
import { NextResponse } from "next/server";
import { normalReading, scenarioReadings, simCow, type Scenario } from "@/lib/herd";
import { prisma } from "@/lib/db";
import { resetFarm } from "@/lib/seed";
import { currentFarm, forgetFarm } from "@/lib/farm";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

// "collar_back" = the labourer straps the collar back on: one normal reading, now.
const SCENARIOS = ["calving", "collar_removed", "blip", "collar_back"] as const;

export async function POST(req: Request) {
  const { cowId, scenario } = (await req.json().catch(() => ({}))) as { cowId?: string; scenario?: string };

  const farmId = await currentFarm();
  if (scenario === "reset") {
    await resetFarm(prisma, farmId);
    forgetFarm(farmId);
    emit({ kind: "reset", farmId });
    return NextResponse.json({ ok: true, scenario });
  }

  const db = cowId ? await prisma.cow.findFirst({ where: { id: cowId, farmId }, select: { id: true, collarId: true, activityScale: true } }) : null;
  if (!db) return NextResponse.json({ error: "unknown cowId" }, { status: 400 });
  const cow = simCow(db);
  if (!SCENARIOS.includes(scenario as (typeof SCENARIOS)[number])) {
    return NextResponse.json({ error: `scenario must be one of ${SCENARIOS.join(", ")}, reset` }, { status: 400 });
  }

  const now = new Date();
  const newest = await prisma.reading.findFirst({ where: { cowId: cow.id }, orderBy: { timestamp: "desc" }, select: { timestamp: true } });
  const readings = scenario === "collar_back" ? [normalReading(cow, now)] : scenarioReadings(cow, scenario as Scenario, now, newest?.timestamp);
  const port = process.env.PORT || "3000";
  const res = await fetch(`http://127.0.0.1:${port}/api/collar/readings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ readings }),
  });
  const body = await res.json();
  return NextResponse.json({ ok: res.ok, scenario, cowId, sent: readings, ingestion: body }, { status: res.ok ? 200 : 500 });
}
