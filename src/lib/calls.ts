import { prisma } from "./db";
import { currentPrompt, start, turn, type ConvState } from "./conversation/engine";
import type { Line } from "./conversation/scripts/calving_trouble.hi";
import { buildSummary, type SummaryLang } from "./i18n/summaries";

const vetLang = (l: string): SummaryLang => (l === "hi" || l === "en" ? l : "te");
import { emit } from "./events";
import { spokenName } from "./names";

const BUTTON_WORD: Record<string, Record<string, string>> = {
  hi: { yes: "हाँ", no: "नहीं", unknown: "पता नहीं" },
  te: { yes: "అవును", no: "కాదు", unknown: "తెలియదు" },
  en: { yes: "Yes", no: "No", unknown: "Don't know" },
};

export class CallError extends Error {
  constructor(message: string, public httpStatus = 400) {
    super(message);
  }
}

async function load(callId: string) {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { cow: true, labourer: true, turns: { orderBy: { createdAt: "asc" } } },
  });
  if (!call) throw new CallError("call not found", 404);
  return call;
}

export async function getCall(callId: string) {
  const call = await load(callId);
  const state = call.state as unknown as ConvState;
  return { call, state, prompt: currentPrompt(state) };
}

async function addCowLines(callId: string, lines: Line[]) {
  for (const l of lines) {
    await prisma.turn.create({ data: { callId, speaker: "COW", text: l.hi, textRoman: l.roman, textEn: l.en } });
  }
}

export async function answerCall(callId: string) {
  const call = await load(callId);
  if (call.status !== "RINGING") throw new CallError(`call is ${call.status}`, 409);
  const st = call.state as unknown as ConvState;
  const lang = st.lang ?? call.language;
  const reply = start({
    labourerName: call.labourer.name,
    cowName: call.cow.name,
    labourerLocal: spokenName(call.labourer.name, call.labourer.nameLocal, lang),
    cowLocal: spokenName(call.cow.name, call.cow.nameLocal, lang),
    script: st.script,
    lang,
  });
  await prisma.call.update({ where: { id: callId }, data: { status: "IN_PROGRESS", state: reply.state } });
  await addCowLines(callId, reply.say);
  emit({ kind: "call", farmId: call.cow.farmId, callId, status: "IN_PROGRESS" });
  return { say: reply.say, done: false, buttonsOnly: false };
}

export async function declineCall(callId: string) {
  const call = await load(callId);
  if (call.status !== "RINGING" && call.status !== "IN_PROGRESS") throw new CallError(`call is ${call.status}`, 409);
  // Declined while ringing → MISSED. Hung up mid-call → COMPLETED with what we have,
  // flagged as unconfirmed (never guess the remaining answers).
  const midCall = call.status === "IN_PROGRESS";
  const state = call.state as unknown as ConvState;
  const input = {
    cowName: call.cow.name,
    breed: call.cow.breed,
    labourerName: call.labourer.name,
    answers: midCall ? state.answers : {},
    script: state.script,
    outcome: midCall ? ("escalated_unknown" as const) : ("missed" as const),
  };
  await prisma.call.update({
    where: { id: callId },
    data: {
      status: midCall ? "COMPLETED" : "MISSED",
      endedAt: new Date(),
      summaryVetLang: buildSummary(input, vetLang(state.lang ?? call.language)),
      summaryEn: buildSummary(input, "en"),
    },
  });
  await closeVetCheck(call.alertId);
  emit({ kind: "call", farmId: call.cow.farmId, callId, status: midCall ? "COMPLETED" : "MISSED" });
}

export async function labourerTurn(
  callId: string,
  input: { text: string; source: "voice" | "button"; sttProvider?: string; confidence?: number },
) {
  const call = await load(callId);
  if (call.status !== "IN_PROGRESS") throw new CallError(`call is ${call.status}`, 409);
  const state = call.state as unknown as ConvState;
  const reply = turn(state, { text: input.text, source: input.source });

  await prisma.turn.create({
    data: {
      callId,
      speaker: "LABOURER",
      text: input.source === "button" ? (BUTTON_WORD[state.lang ?? "hi"] ?? BUTTON_WORD.hi)[input.text] ?? input.text : input.text,
      parsed: reply.parsed,
      sttProvider: input.source === "button" ? "button" : input.sttProvider ?? "browser",
      confidence: input.confidence ?? null,
    },
  });
  await addCowLines(callId, reply.say);

  const data: Record<string, unknown> = { state: reply.state };
  if (reply.done) {
    const s = {
      cowName: call.cow.name,
      breed: call.cow.breed,
      labourerName: call.labourer.name,
      answers: reply.state.answers,
      script: reply.state.script,
      outcome: reply.state.outcome === "escalated_unknown" ? ("escalated_unknown" as const) : ("completed" as const),
    };
    Object.assign(data, {
      status: "COMPLETED",
      endedAt: new Date(),
      summaryVetLang: buildSummary(s, vetLang(state.lang ?? call.language)),
      summaryEn: buildSummary(s, "en"),
    });
  }
  await prisma.call.update({ where: { id: callId }, data });
  emit({ kind: "turn", farmId: call.cow.farmId, callId });
  if (reply.done) await closeVetCheck(call.alertId);
  if (reply.done) emit({ kind: "call", farmId: call.cow.farmId, callId, status: "COMPLETED" });

  return { say: reply.say, done: reply.done, parsed: reply.parsed, buttonsOnly: reply.state.buttonsOnly };
}

/** A check the vet asked for is finished once the call ends — it shouldn't leave her on "Watch". */
async function closeVetCheck(alertId: string) {
  await prisma.alert.updateMany({ where: { id: alertId, type: "VET_CHECK", resolvedAt: null }, data: { resolvedAt: new Date() } });
}
