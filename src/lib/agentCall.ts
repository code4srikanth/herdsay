// AI calls: Meta writes the cow's brief from what the collar and the farm know,
// the ElevenLabs agent speaks it live on the labourer's phone, and afterwards Meta reads
// the conversation back into the same four answers the vet's summary is built from.
// Every step has a fallback, so a call never breaks because one service is slow.
import { prisma } from "./db";
import { questionsEn, type ConvState, type ScriptKind } from "./conversation/engine";
import { buildSummary, type Answers, type AnswerValue, type SummaryLang } from "./i18n/summaries";
import { LANGUAGE_NAMES } from "./herd";
import { spokenName } from "./names";
import { emit } from "./events";
import { metaConfigured, metaJson } from "./ai/meta";
import { conversationTranscript, elevenConfigured, ensureAgent, signedUrl } from "./ai/eleven";
import { CallError } from "./calls";

export type Brief = { prompt: string; firstMessage: string; language: string; by: "meta" | "template" };
export type LiveLine = { role: "agent" | "user"; text: string; via?: "voice" | "wispr" | "button" };

/** Voice tags like [slow] are for the voice, not for reading. */
export const clean = (t: string) => t.replace(/\[[^\]]{1,30}\]\s*/g, "").trim();
const vetLang = (l: string): SummaryLang => (l === "hi" || l === "en" ? l : "te");
const langName = (code: string) => LANGUAGE_NAMES[code]?.en ?? code;

async function loadFull(callId: string) {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: {
      labourer: true,
      alert: true,
      cow: { include: { history: { orderBy: { date: "desc" } } } },
    },
  });
  if (!call) throw new CallError("call not found", 404);
  return call;
}

type Full = Awaited<ReturnType<typeof loadFull>>;

function facts(call: Full) {
  const st = call.state as unknown as ConvState;
  const kind: ScriptKind = st.script ?? "calving";
  const due = call.cow.history.find((h) => h.type === "EXPECTED_CALVING");
  const days = due ? Math.round((due.date.getTime() - Date.now()) / 86400000) : null;
  return {
    kind,
    language: st.lang ?? call.language,
    cow: { name: call.cow.name, spoken: spokenName(call.cow.name, call.cow.nameLocal, st.lang ?? call.language), breed: call.cow.breed, ageYears: call.cow.ageYears, calvings: call.cow.parity },
    labourer: { name: call.labourer.name, spoken: spokenName(call.labourer.name, call.labourer.nameLocal, st.lang ?? call.language), ownLanguage: langName(call.labourer.language) },
    calvingDue: days === null ? "not recorded" : days >= 0 ? `in ${days} days` : `${-days} days ago`,
    why: (call.alert.reasons as string[]) ?? [],
    calledBy: call.initiatedBy === "vet" ? "the vet asked for this call" : "the collar raised an alert",
    questions: questionsEn(kind),
  };
}

function templateBrief(f: ReturnType<typeof facts>): Brief {
  const L = langName(f.language);
  const qs = f.questions.map((q) => `- ${q.id}: ${q.text}`).join("\n");
  return {
    by: "template",
    language: f.language,
    firstMessage:
      f.language === "te"
        ? `${f.labourer.spoken}, నేను ${f.cow.spoken} ని మాట్లాడుతున్నాను. కొన్ని ప్రశ్నలు అడుగుతాను.`
        : f.language === "hi"
          ? `${f.labourer.spoken}, मैं ${f.cow.spoken} बोल रही हूँ। कुछ बातें पूछनी हैं।`
          : `${f.labourer.spoken}, this is ${f.cow.spoken}. I need to ask you a few things.`,
    prompt: `You are ${f.cow.name}, a ${f.cow.breed} dairy cow, phoning ${f.labourer.name}, the farm labourer who looks after you. Speak warmly, simply and briefly, like a village voice call. Start in ${L}. If ${f.labourer.name} answers in another language (his own language is ${f.labourer.ownLanguage}), from your very next sentence speak ONLY that language, written in its own script (Hindi in Devanagari, and so on), for the rest of the call. Do not announce the switch.
Why you are calling: ${f.calledBy}. ${f.why.join(". ")}. Calving due: ${f.calvingDue}. Tell him in one plain sentence a labourer understands; never say numbers, percentages or anything about sensors.
Ask these one at a time and wait for each answer. Accept yes / no / don't know; if unclear, ask once more more simply:
${qs}
${f.kind === "calving" ? "Skip q3 if the water bag is not visible." : ""}
Never give medical advice or diagnoses. When done, thank him, say the doctor has been told, and end the call.`,
  };
}

export async function makeBrief(callId: string): Promise<Brief> {
  const call = await loadFull(callId);
  const st = call.state as unknown as ConvState & { brief?: Brief };
  if (st.brief) return st.brief;
  const f = facts(call);
  let brief = templateBrief(f);
  if (metaConfigured()) {
    try {
      const out = await metaJson<{ prompt?: string; firstMessage?: string }>(
        `You write the system prompt for a voice AI that plays a dairy cow phoning the labourer who looks after her, so the vet can learn what is happening. Reply with JSON only: {"prompt": string, "firstMessage": string}.
Rules for "prompt" (written in English, for the voice AI):
- It is the cow (first person), warm, short sentences, like a village phone call. No medical advice or diagnosis, ever.
- Start in the call language; if the labourer replies in another language, the AI must, from its very next sentence, speak ONLY his language, written in that language's own script, for the rest of the call, without announcing the switch. Say this explicitly in the prompt.
- Give it the situation in one or two plain sentences a farm labourer understands (e.g. "I am very restless and I think my calf is coming"). Never mention numbers, percentages, sensors or data.
- No stage directions or bracketed tags like [slow].
- It must ask exactly the listed questions, one at a time, waiting for each answer, accepting yes / no / don't know, asking once more simply if unclear, following any skip rule.
- After the last answer: thank him by name, say the doctor has been told, then end the call.
Rules for "firstMessage": one or two short sentences IN THE CALL LANGUAGE (native script), greeting the labourer by name, saying who is calling and why, in plain words. Do not ask a question yet.`,
        JSON.stringify({ callLanguage: langName(f.language), ...f }),
      );
      if (out.prompt && out.firstMessage) brief = { prompt: out.prompt, firstMessage: out.firstMessage, language: f.language, by: "meta" };
    } catch (e) {
      console.warn("[brief] Meta failed, using template:", (e as Error).message);
    }
  }
  await prisma.call.update({ where: { id: callId }, data: { state: { ...st, brief } as object } });
  return brief;
}

/** Answer the call with the AI agent. Returns null when ElevenLabs is not set up (the scripted call is used instead). */
export async function startAgentCall(callId: string) {
  if (!elevenConfigured()) return null;
  const call = await loadFull(callId);
  if (call.status !== "RINGING" && call.status !== "IN_PROGRESS") throw new CallError(`call is ${call.status}`, 409);
  // the brief is normally written while the phone rings; if Meta is still busy, don't keep him waiting
  const briefing = makeBrief(callId);
  const quick = new Promise<Brief>((r) => setTimeout(() => r(templateBrief(facts(call))), 4000));
  const [brief, agentId] = await Promise.all([Promise.race([briefing, quick]), ensureAgent()]);
  const url = await signedUrl(agentId);
  if (call.status === "RINGING") {
    await prisma.call.update({ where: { id: callId }, data: { status: "IN_PROGRESS" } });
    emit({ kind: "call", farmId: call.cow.farmId, callId, status: "IN_PROGRESS" });
  }
  return { signedUrl: url, brief };
}

/** The call ended: store the transcript, read the answers, write the vet's summary. */
export async function finishAgentCall(callId: string, conversationId: string | null, live: LiveLine[]) {
  const call = await loadFull(callId);
  if (call.status !== "IN_PROGRESS") return { status: call.status };
  const st = call.state as unknown as ConvState & { brief?: Brief };
  const f = facts(call);

  // prefer ElevenLabs' own transcript; keep which answers came through Wispr Flow from the phone
  let lines: LiveLine[] = live;
  if (conversationId) {
    const t = await conversationTranscript(conversationId).catch(() => null);
    if (t?.length) {
      const typed = new Map(live.filter((l) => l.role === "user").map((l) => [l.text.trim(), l.via]));
      lines = t.filter((x) => x.message).map((x) => ({ role: x.role, text: clean(x.message!), via: x.role === "user" ? typed.get(x.message!.trim()) ?? "voice" : undefined }));
    }
  }

  for (const l of lines) {
    await prisma.turn.create({
      data: {
        callId,
        speaker: l.role === "agent" ? "COW" : "LABOURER",
        text: l.text,
        sttProvider: l.role === "user" ? (l.via === "wispr" ? "wispr" : l.via === "button" ? "button" : "elevenlabs") : null,
      },
    });
  }

  const answers: Answers = {};
  let notes = "";
  let notesVet = "";
  const said = lines.filter((l) => l.role === "user").length;
  if (said && metaConfigured()) {
    try {
      const out = await metaJson<{ answers?: Record<string, string>; notes?: string; notesVet?: string }>(
        `You read a phone conversation between a voice AI (playing a cow) and a farm labourer, in any language. For each listed question decide the labourer's answer. Reply with JSON only: {"answers": {"q1": "yes"|"no"|"unknown"|"not_asked", ...}, "notes": string, "notesVet": string}. "unknown" = he said he doesn't know or was unclear. "not_asked" = the question never came up. "notes" = anything else the vet should know that he said, one short English sentence, or "". "notesVet" = the same sentence in ${langName(vetLang(st.lang ?? call.language))} (native script), or "".`,
        JSON.stringify({ questions: f.questions, conversation: lines.map((l) => `${l.role === "agent" ? "COW" : "LABOURER"}: ${l.text}`) }),
      );
      for (const q of f.questions) {
        const v = out.answers?.[q.id];
        if (v === "yes" || v === "no" || v === "unknown" || v === "not_asked") answers[q.id] = v as AnswerValue;
      }
      notes = (out.notes ?? "").trim();
      notesVet = (out.notesVet ?? "").trim() || notes;
    } catch (e) {
      console.warn("[finish] Meta failed:", (e as Error).message);
    }
  }

  const complete = f.questions.every((q) => answers[q.id] && answers[q.id] !== "unknown");
  const input = {
    cowName: call.cow.name,
    breed: call.cow.breed,
    labourerName: call.labourer.name,
    answers,
    script: f.kind,
    outcome: !said ? ("missed" as const) : complete ? ("completed" as const) : ("escalated_unknown" as const),
  };
  const withNotes = (s: string, n: string) => (n ? `${s}\n${n}` : s);
  await prisma.call.update({
    where: { id: callId },
    data: {
      status: said ? "COMPLETED" : "MISSED",
      endedAt: new Date(),
      state: { ...st, step: "done", answers, outcome: input.outcome === "completed" ? "completed" : "escalated_unknown", conversationId } as object,
      summaryVetLang: withNotes(buildSummary(input, vetLang(st.lang ?? call.language)), notesVet),
      summaryEn: withNotes(buildSummary(input, "en"), notes),
    },
  });
  await prisma.alert.updateMany({ where: { id: call.alertId, type: "VET_CHECK", resolvedAt: null }, data: { resolvedAt: new Date() } });
  emit({ kind: "turn", farmId: call.cow.farmId, callId });
  emit({ kind: "call", farmId: call.cow.farmId, callId, status: said ? "COMPLETED" : "MISSED" });
  return { status: said ? "COMPLETED" : "MISSED", answers };
}
