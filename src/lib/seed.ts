// Farms. Every visitor gets their own copy of the Shamshabad farm (cookie hs_farm), so
// two judges testing at the same time never ring each other's phones. Requests without
// a cookie (scripts, smoke test) use the default farm with the plain seed ids.
import type { PrismaClient } from "@prisma/client";
import { COWS, FARM, LABOURERS, normalReading, simCow, VET } from "./herd";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const DEFAULT_FARM = FARM.id;
export const FARM_TTL_MS = DAY;

/** Seed ids are plain on the default farm and prefixed on visitor farms. */
export const sid = (farmId: string, base: string) => (farmId === DEFAULT_FARM ? base : `${farmId}_${base}`);
/** Collar label as printed on the collar (without the farm prefix). */
export const collarLabel = (collarId: string) => collarId.split("_").pop() ?? collarId;

function topOfHour(d: Date) {
  return new Date(Math.floor(d.getTime() / HOUR) * HOUR);
}

export async function seedStatic(prisma: PrismaClient, farmId = DEFAULT_FARM) {
  const farm = { ...FARM, id: farmId };
  await prisma.farm.upsert({ where: { id: farmId }, update: {}, create: farm });
  const vet = { ...VET, id: sid(farmId, VET.id), farmId };
  await prisma.vet.upsert({ where: { id: vet.id }, update: {}, create: vet });
  for (const l of LABOURERS) {
    const data = { ...l, id: sid(farmId, l.id), farmId };
    await prisma.labourer.upsert({ where: { id: data.id }, update: { nameLocal: l.nameLocal }, create: data });
  }
  for (const c of COWS) {
    const id = sid(farmId, c.id);
    const fixed = { colour: c.colour, photoUrl: c.photoUrl, nameLocal: c.nameLocal, activityScale: c.scale };
    await prisma.cow.upsert({
      where: { id },
      update: fixed,
      create: {
        id,
        name: c.name,
        breed: c.breed,
        ageYears: c.ageYears,
        parity: c.parity,
        collarId: sid(farmId, c.collarId),
        labourerId: sid(farmId, c.labourerId),
        farmId,
        ...fixed,
      },
    });
  }
}

/** Vet-confirmed history. Gauri's calving date is kept ~5 days ahead (refreshed if it has passed). */
export async function seedHistory(prisma: PrismaClient, now: Date, opts: { refreshCalving?: boolean; farmId?: string } = {}) {
  const f = opts.farmId ?? DEFAULT_FARM;
  const fixed = [
    { id: "h-gauri-preg", cowId: "cow-gauri", type: "PREGNANCY" as const, date: new Date(now.getTime() - 275 * DAY), details: "Confirmed pregnant (rectal palpation)" },
    { id: "h-lakshmi-note", cowId: "cow-lakshmi", type: "NOTE" as const, date: new Date(now.getTime() - 40 * DAY), details: "In milk, ~12 L/day" },
    { id: "h-nandini-mastitis", cowId: "cow-nandini", type: "TREATMENT" as const, date: new Date(now.getTime() - 10 * DAY), details: "Treated for mastitis, recovered" },
    { id: "h-kamdhenu-fmd", cowId: "cow-kamdhenu", type: "VACCINATION" as const, date: new Date(now.getTime() - 6 * DAY), details: "FMD vaccination" },
  ];
  for (const h of fixed) {
    const id = sid(f, h.id);
    await prisma.historyEntry.upsert({
      where: { id },
      update: {},
      create: { ...h, id, cowId: sid(f, h.cowId), confirmedByVet: true },
    });
  }
  const cid = sid(f, "h-gauri-calving");
  const calving = await prisma.historyEntry.findUnique({ where: { id: cid } });
  const due = new Date(now.getTime() + 5 * DAY);
  if (!calving) {
    await prisma.historyEntry.create({
      data: { id: cid, cowId: sid(f, "cow-gauri"), type: "EXPECTED_CALVING", date: due, details: "Expected calving", confirmedByVet: true },
    });
  } else if (opts.refreshCalving || calving.date.getTime() < now.getTime()) {
    await prisma.historyEntry.update({ where: { id: cid }, data: { date: due } });
  }
}

/** 7 days of hourly history for one cow (skips hours already stored). */
export async function backfillCow(prisma: PrismaClient, cow: { id: string; collarId: string; activityScale: number }, now: Date) {
  const end = topOfHour(now);
  const last = await prisma.reading.findFirst({ where: { cowId: cow.id }, orderBy: { timestamp: "desc" } });
  let from: Date;
  if (!last || now.getTime() - last.timestamp.getTime() > DAY) {
    await prisma.reading.deleteMany({ where: { cowId: cow.id } });
    from = new Date(end.getTime() - 7 * DAY);
  } else {
    from = new Date(topOfHour(last.timestamp).getTime() + HOUR);
  }
  const sim = simCow(cow);
  const rows = [];
  for (let t = from.getTime(); t <= end.getTime(); t += HOUR) {
    rows.push({ ...normalReading(sim, new Date(t)), cowId: cow.id, timestamp: new Date(t) });
  }
  // and one from this minute, so her collar is live straight away
  const minute = Math.floor(now.getTime() / 60000) * 60000;
  if (minute > end.getTime()) rows.push({ ...normalReading(sim, new Date(minute)), cowId: cow.id, timestamp: new Date(minute) });
  if (rows.length) await prisma.reading.createMany({ data: rows, skipDuplicates: true });
  const newest = await prisma.reading.findFirst({ where: { cowId: cow.id }, orderBy: { timestamp: "desc" } });
  if (newest) await prisma.cow.update({ where: { id: cow.id }, data: { lastSeenAt: newest.timestamp } });
}

export async function seedReadings(prisma: PrismaClient, now: Date, farmId?: string) {
  const cows = await prisma.cow.findMany({ where: farmId ? { farmId } : {}, select: { id: true, collarId: true, activityScale: true } });
  for (const c of cows) await backfillCow(prisma, c, now);
}

export async function seedFarm(prisma: PrismaClient, farmId: string, now = new Date()) {
  await seedStatic(prisma, farmId);
  await seedHistory(prisma, now, { farmId });
  await seedReadings(prisma, now, farmId);
}

export async function seedAll(prisma: PrismaClient, now = new Date()) {
  await seedFarm(prisma, DEFAULT_FARM, now);
}

/** Wipe one farm's alerts, calls, readings and added cows/labourers, then reseed it fresh. */
export async function resetFarm(prisma: PrismaClient, farmId = DEFAULT_FARM, now = new Date()) {
  await wipeFarm(prisma, farmId, { keepFarm: true });
  await seedFarm(prisma, farmId, now);
  await seedHistory(prisma, now, { farmId, refreshCalving: true });
}

/** Back-compat: reset the default farm. */
export async function resetAll(prisma: PrismaClient, now = new Date()) {
  await resetFarm(prisma, DEFAULT_FARM, now);
}

export async function wipeFarm(prisma: PrismaClient, farmId: string, opts: { keepFarm?: boolean } = {}) {
  const cow = { cow: { farmId } };
  await prisma.turn.deleteMany({ where: { call: cow } });
  await prisma.call.deleteMany({ where: cow });
  await prisma.alert.deleteMany({ where: cow });
  await prisma.reading.deleteMany({ where: cow });
  await prisma.historyEntry.deleteMany({ where: cow });
  await prisma.cow.deleteMany({ where: { farmId } });
  await prisma.labourer.deleteMany({ where: { farmId } });
  if (!opts.keepFarm) {
    await prisma.vet.deleteMany({ where: { farmId } });
    await prisma.farm.deleteMany({ where: { id: farmId } });
  }
}
