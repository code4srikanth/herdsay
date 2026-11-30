// DB wrapper around the pure alert engine: validate → store → evaluate → alert/call.
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { evaluate, isLowQuality, validateReading, type RawReading } from "./alert-engine";
import { initialState, scriptFor } from "./conversation/engine";
import { emit } from "./events";
import { LANGUAGE_NAMES } from "./herd";

const DAY = 24 * 60 * 60 * 1000;
const RANK = { NORMAL: 0, WATCH: 1, CHECK_COLLAR: 2, URGENT: 3 } as const;
type Status = keyof typeof RANK;

export type IngestResult =
  | { status: "stored"; readingId: string; cowStatus: Status; alertId?: string; callId?: string; reasons?: string[] }
  | { status: "rejected"; errors: string[]; httpStatus: number };

export async function ingestReading(raw: RawReading, now = new Date()): Promise<IngestResult> {
  const v = validateReading(raw, now);
  if (!v.ok) return { status: "rejected", errors: v.errors, httpStatus: 400 };
  const r = v.reading;

  const cow = await prisma.cow.findUnique({ where: { collarId: r.collarId }, include: { labourer: true } });
  if (!cow) return { status: "rejected", errors: [`unknown collar ${r.collarId}`], httpStatus: 404 };

  let reading;
  try {
    reading = await prisma.reading.create({
      data: { ...r, cowId: cow.id, lowConfidence: isLowQuality(r) },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { status: "rejected", errors: ["duplicate reading (same collar and timestamp)"], httpStatus: 409 };
    }
    throw e;
  }

  const [readings, calving, lastCall] = await Promise.all([
    prisma.reading.findMany({
      where: { cowId: cow.id, timestamp: { gte: new Date(r.timestamp.getTime() - 8 * DAY), lte: r.timestamp } },
      orderBy: { timestamp: "asc" },
    }),
    prisma.historyEntry.findFirst({
      where: { cowId: cow.id, type: "EXPECTED_CALVING", confirmedByVet: true },
      orderBy: { date: "desc" },
    }),
    // cooldown counts only calls for a still-open problem; once she's back to normal, a new episode can call again
    prisma.call.findFirst({ where: { cowId: cow.id, alert: { resolvedAt: null } }, orderBy: { createdAt: "desc" } }),
  ]);

  const decision = evaluate({
    readings,
    calvingDueAt: calving?.date ?? null,
    lastCallAt: lastCall?.createdAt ?? null,
    now,
  });

  let alertId: string | undefined;
  let callId: string | undefined;
  let reasons = decision.alert?.reasons;

  // A normal reading after a collar problem means the collar is back: resolve it.
  if (decision.status !== "CHECK_COLLAR") {
    await prisma.alert.updateMany({
      where: { cowId: cow.id, type: "COLLAR_ISSUE", resolvedAt: null },
      data: { resolvedAt: now },
    });
  }

  if (decision.alert) {
    const open = await prisma.alert.findFirst({
      where: { cowId: cow.id, type: decision.alert.type, resolvedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (open) {
      // Dedup: same problem still open → refresh it, don't create a new alert.
      await prisma.alert.update({
        where: { id: open.id },
        data: { reasons: decision.alert.reasons, confidence: decision.alert.confidence },
      });
      alertId = open.id;
    } else {
      const a = await prisma.alert.create({
        data: {
          cowId: cow.id,
          tier: decision.alert.tier,
          type: decision.alert.type,
          reasons: decision.alert.reasons,
          confidence: decision.alert.confidence,
        },
      });
      alertId = a.id;
    }
    emit({ kind: "alert", farmId: cow.farmId, cowId: cow.id, alertId });

    if (decision.shouldCall && alertId) {
      const active = await prisma.call.findFirst({
        where: { cowId: cow.id, status: { in: ["RINGING", "IN_PROGRESS"] } },
      });
      const vet = await prisma.vet.findFirst({ where: { farmId: cow.farmId } });
      const callLanguage = vet?.language ?? "hi";
      const script = scriptFor(callLanguage);
      if (!active && script) {
        const call = await prisma.call.create({
          data: {
            alertId,
            cowId: cow.id,
            labourerId: cow.labourerId,
            language: callLanguage,
            script,
            state: initialState("calving", callLanguage),
          },
        });
        callId = call.id;
        emit({ kind: "call", farmId: cow.farmId, callId, status: "RINGING" });
        void import("./agentCall").then((m) => m.makeBrief(call.id)).catch(() => {}); // the brief is ready by the time he answers
      } else if (!active && !script) {
        const lang = LANGUAGE_NAMES[cow.labourer.language]?.en ?? cow.labourer.language;
        reasons = [...decision.alert.reasons, `No ${lang} voice script yet — phone ${cow.labourer.name} directly`];
        await prisma.alert.update({ where: { id: alertId }, data: { reasons } });
      } else if (active) {
        callId = active.id;
      }
    }
  }

  // Status = most severe of (this decision, any still-open alert).
  const openAlerts = await prisma.alert.findMany({ where: { cowId: cow.id, resolvedAt: null } });
  let status: Status = decision.status;
  for (const a of openAlerts) {
    const s: Status = a.type === "COLLAR_ISSUE" ? "CHECK_COLLAR" : a.tier === "URGENT" ? "URGENT" : "WATCH";
    if (RANK[s] > RANK[status]) status = s;
  }

  const lastSeenAt = !cow.lastSeenAt || r.timestamp > cow.lastSeenAt ? r.timestamp : cow.lastSeenAt;
  await prisma.cow.update({ where: { id: cow.id }, data: { status, lastSeenAt } });
  emit({ kind: "cow", farmId: cow.farmId, cowId: cow.id });

  return { status: "stored", readingId: reading.id, cowStatus: status, alertId, callId, reasons };
}
