// Which farm is this request for? The hs_farm cookie (set by middleware on first visit)
// names the visitor's own farm; no cookie → the default farm. Farms are created lazily.
import { cookies } from "next/headers";
import { prisma } from "./db";
import { DEFAULT_FARM, FARM_TTL_MS, seedFarm, wipeFarm } from "./seed";

export const FARM_COOKIE = "hs_farm";
export const FARM_ID_RE = /^f[a-z0-9]{6,12}$/;

const g = globalThis as unknown as { __farms?: Map<string, Promise<void>>; __farmSeen?: Map<string, number> };
const ready = (g.__farms ??= new Map());
/** Last time each farm was looked at; the collar heartbeat only runs for farms in use. */
export const farmSeen = (g.__farmSeen ??= new Map());

export async function ensureFarm(farmId: string) {
  let p = ready.get(farmId);
  if (!p) {
    p = (async () => {
      const f = await prisma.farm.findUnique({ where: { id: farmId } });
      if (!f || !(await prisma.cow.count({ where: { farmId } }))) await seedFarm(prisma, farmId);
    })();
    ready.set(farmId, p);
    p.catch(() => ready.delete(farmId));
  }
  await p;
}

export function farmIdFromCookie(): string {
  const v = cookies().get(FARM_COOKIE)?.value;
  return v && FARM_ID_RE.test(v) ? v : DEFAULT_FARM;
}

/** The current request's farm, created if needed. */
export async function currentFarm(): Promise<string> {
  const id = farmIdFromCookie();
  farmSeen.set(id, Date.now());
  await ensureFarm(id);
  return id;
}

/** Forget a farm (after reset or expiry) so it is reseeded on next use. */
export function forgetFarm(farmId: string) {
  ready.delete(farmId);
}

/** Visitor farms live 24 h. */
export async function expireFarms(now = Date.now()) {
  const old = await prisma.farm.findMany({ where: { id: { not: DEFAULT_FARM }, createdAt: { lt: new Date(now - FARM_TTL_MS) } }, select: { id: true } });
  for (const f of old) {
    if (now - (farmSeen.get(f.id) ?? 0) < 30 * 60 * 1000) continue; // still in use: keep it
    await wipeFarm(prisma, f.id);
    forgetFarm(f.id);
    farmSeen.delete(f.id);
  }
}
