// Add a cow to your farm. She gets the next collar ID, a collar colour, a labourer (existing
// or new, in their own language) and 7 days of collar history so her own "normal" exists at once.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { COLLAR_COLOURS, LANGUAGE_NAMES, randomScale } from "@/lib/herd";
import { emit } from "@/lib/events";
import { currentFarm } from "@/lib/farm";
import { backfillCow, sid } from "@/lib/seed";

export const dynamic = "force-dynamic";

const DAY = 24 * 60 * 60 * 1000;

type Body = {
  name?: string;
  nameLocal?: string;
  breed?: string;
  ageYears?: number;
  parity?: number;
  colour?: string;
  calvingDueDays?: number | string | null;
  labourerId?: string;
  labourer?: { name?: string; nameLocal?: string; language?: string; homeState?: string; phone?: string };
};

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const uniq = () => Date.now().toString(36).slice(-4);

export async function POST(req: Request) {
  const farmId = await currentFarm();
  const b = (await req.json().catch(() => ({}))) as Body;
  const name = b.name?.trim();
  const errors: string[] = [];
  if (!name || name.length > 30) errors.push("Give her a name (up to 30 letters).");
  const ageYears = Math.round(Number(b.ageYears ?? 4));
  const parity = Math.round(Number(b.parity ?? 0));
  if (!(ageYears >= 1 && ageYears <= 25)) errors.push("Age must be 1–25 years.");
  if (!(parity >= 0 && parity <= 15)) errors.push("Calvings must be 0–15.");
  const rawDue = b.calvingDueDays;
  const due = rawDue === null || rawDue === undefined || rawDue === "" ? null : Math.round(Number(rawDue));
  if (due !== null && !(due >= -2 && due <= 300)) errors.push("Calving due must be between −2 and 300 days.");

  let labourerId = b.labourerId;
  if (labourerId) {
    if (!(await prisma.labourer.findFirst({ where: { id: labourerId, farmId } }))) errors.push("Unknown labourer.");
  } else {
    const l = b.labourer;
    if (!l?.name?.trim()) errors.push("Choose who looks after her, or add a new labourer.");
    else if (!l.language || !LANGUAGE_NAMES[l.language]) errors.push("Choose the labourer's language.");
  }
  if (errors.length) return NextResponse.json({ errors }, { status: 400 });

  const cows = await prisma.cow.findMany({ where: { farmId }, select: { collarId: true, colour: true } });

  if (!labourerId) {
    const l = b.labourer!;
    let id = sid(farmId, `lab-${slug(l.name!)}`);
    if (await prisma.labourer.findUnique({ where: { id } })) id = `${id}-${uniq()}`;
    await prisma.labourer.create({
      data: {
        id,
        name: l.name!.trim(),
        nameLocal: l.nameLocal?.trim() || null,
        language: l.language!,
        homeState: l.homeState?.trim() || "—",
        phone: l.phone?.trim() || "—",
        farmId,
      },
    });
    labourerId = id;
  }

  const max = cows.reduce((m, c) => Math.max(m, Number(c.collarId.match(/(\d+)$/)?.[1] ?? 0)), 0);
  const collarId = sid(farmId, `HS-C-${String(max + 1).padStart(3, "0")}`);
  const used = new Set(cows.map((c) => c.colour));
  const colour = b.colour && COLLAR_COLOURS.includes(b.colour) ? b.colour : COLLAR_COLOURS.find((c) => !used.has(c)) ?? COLLAR_COLOURS[cows.length % COLLAR_COLOURS.length];
  let id = sid(farmId, `cow-${slug(name!)}`);
  if (await prisma.cow.findUnique({ where: { id } })) id = `${id}-${uniq()}`;

  const now = new Date();
  const activityScale = randomScale(id);
  await prisma.cow.create({
    data: {
      id,
      name: name!,
      nameLocal: b.nameLocal?.trim() || null,
      breed: b.breed?.trim() || "Desi",
      ageYears,
      parity,
      collarId,
      colour,
      activityScale,
      labourerId,
      farmId,
    },
  });
  if (due !== null) {
    await prisma.historyEntry.create({
      data: { id: `h-${id}-calving`, cowId: id, type: "EXPECTED_CALVING", date: new Date(now.getTime() + due * DAY), details: "Expected calving", confirmedByVet: true },
    });
  }
  await backfillCow(prisma, { id, collarId, activityScale }, now);

  emit({ kind: "cow", farmId, cowId: id });
  return NextResponse.json({ ok: true, id, collarId }, { status: 201 });
}
