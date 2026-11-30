// Runs once when the server starts: seed the default farm (idempotent), then
//  · the collar heartbeat: every collar on every farm in use sends a normal reading once a minute
//  · ringing calls nobody answers become MISSED after 45 s (the vet is told)
//  · visitor farms expire after 24 h
import { prisma } from "./db";
import { seedAll, DEFAULT_FARM } from "./seed";
import { normalReading, simCow } from "./herd";
import { ingestReading } from "./ingest";
import { isFlat } from "./baseline";
import { declineCall } from "./calls";
import { expireFarms, farmSeen } from "./farm";

const MIN = 60 * 1000;
export const RING_TIMEOUT_MS = 45 * 1000;

let beating = false;
async function heartbeat() {
  if (beating) return;
  beating = true;
  try {
    const now = new Date();
    const at = new Date(Math.floor(now.getTime() / MIN) * MIN);
    const active = [...farmSeen.entries()].filter(([, t]) => now.getTime() - t < 30 * MIN).map(([id]) => id);
    if (!active.includes(DEFAULT_FARM)) active.push(DEFAULT_FARM);
    const cows = await prisma.cow.findMany({ where: { farmId: { in: active } }, select: { id: true, collarId: true, activityScale: true } });
    for (const c of cows) {
      const last = await prisma.reading.findFirst({ where: { cowId: c.id }, orderBy: { timestamp: "desc" } });
      if (last && isFlat(last)) continue; // collar is off: silent until it is put back
      if (last && at.getTime() - last.timestamp.getTime() < 50 * 1000) continue; // just sent data
      await ingestReading(normalReading(simCow(c), at), now);
    }
    await expireFarms(now.getTime());
  } finally {
    beating = false;
  }
}

async function missUnanswered() {
  const stale = await prisma.call.findMany({ where: { status: "RINGING", createdAt: { lt: new Date(Date.now() - RING_TIMEOUT_MS) } }, select: { id: true } });
  for (const c of stale) await declineCall(c.id).catch(() => {});
}

export async function boot() {
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      await seedAll(prisma);
      console.log("[herdsay] seed ok");
      break;
    } catch (e) {
      console.warn(`[herdsay] seed attempt ${attempt} failed: ${(e as Error).message.split("\n")[0]}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  setInterval(() => heartbeat().catch((e) => console.warn("[herdsay] heartbeat", e.message)), MIN);
  setInterval(() => missUnanswered().catch((e) => console.warn("[herdsay] ring timeout", e.message)), 5000);
}
