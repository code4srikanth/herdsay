// Scripted conversation state machine. Pure functions: no DB, no I/O, fully unit-tested.
// (LLM conversation mode was deliberately cut: the scripted flow is safer, instant,
//  works offline, and every line can be reviewed by a vet in advance.)

import { parseAnswer, type Parsed } from "./parser";
import {
  closing,
  escalateUnknown,
  opening,
  questions,
  useButtons,
  type Line,
  type QuestionId,
} from "./scripts/calving_trouble.hi";
import * as check from "./scripts/health_check.hi";
import * as calvingTe from "./scripts/calving_trouble.te";
import * as checkTe from "./scripts/health_check.te";
import type { Answers } from "../i18n/summaries";

export const SCRIPT_ID = "calving_trouble.hi";
export const CHECK_SCRIPT_ID = "health_check.hi";
export type ScriptKind = "calving" | "check";

type Opening = (labourer: string, cow: string) => Line;
type Pack = { opening: Opening; questions: Record<QuestionId, { ask: Line; simpler: Line }>; closing: Line; useButtons: Line; escalateUnknown: Line };

/** Call languages with a written script. The call is in the vet's language. */
const PACKS: Record<string, Record<ScriptKind, Pack>> = {
  hi: {
    calving: { opening: (l, c) => opening(l, c), questions, closing, useButtons, escalateUnknown },
    check: { opening: (l, c) => check.opening(l, c), questions: check.questions, closing: check.closing, useButtons, escalateUnknown },
  },
  te: {
    calving: { ...calvingTe },
    check: { opening: checkTe.opening, questions: checkTe.questions, closing: checkTe.closing, useButtons: calvingTe.useButtons, escalateUnknown: calvingTe.escalateUnknown },
  },
};
const toEn = (l: Line): Line => ({ hi: l.en, roman: l.en, en: l.en });
const enQ = (qs: Pack["questions"]) =>
  Object.fromEntries(Object.entries(qs).map(([k, q]) => [k, { ...q, ask: toEn(q.ask), simpler: toEn(q.simpler) }])) as Pack["questions"];
PACKS.en = {
  calving: { opening: (l, c) => toEn(opening(l, c)), questions: enQ(questions), closing: toEn(closing), useButtons: toEn(useButtons), escalateUnknown: toEn(escalateUnknown) },
  check: { opening: (l, c) => toEn(check.opening(l, c)), questions: enQ(check.questions), closing: toEn(check.closing), useButtons: toEn(useButtons), escalateUnknown: toEn(escalateUnknown) },
};
/** Languages a call (and the vet's summary) can be in. */
export const CALL_LANGUAGES = ["te", "hi", "en"];
const callLang = (lang?: string) => (lang && PACKS[lang] ? lang : "hi");

/** The question set for a call: calving trouble (Herdsay's own calls) or a vet-requested health check, in the call's language. */
function pack(kind: ScriptKind = "calving", lang?: string): Pack {
  return PACKS[callLang(lang)][kind];
}
export const MAX_RETRIES = 2;

export type ConvState = {
  step: QuestionId | "ringing" | "done";
  retries: number;
  buttonsOnly: boolean;
  answers: Answers;
  outcome?: "completed" | "escalated_unknown";
  script?: ScriptKind;
  /** language the cow speaks on this call (the vet's language) */
  lang?: string;
};

export type Reply = {
  state: ConvState;
  say: Line[];
  done: boolean;
  parsed?: Parsed;
};

/**
 * Every call can be placed. The cow speaks the call language (the vet's language, falling
 * back to Hindi if that language has no script yet); the labourer may answer in any
 * language — the parser and Wispr understand yes / no / don't know in 11 languages.
 */
export function scriptFor(language: string, kind: ScriptKind = "calving"): string | null {
  return `${kind === "check" ? "health_check" : "calving_trouble"}.${callLang(language)}`;
}

export function initialState(kind: ScriptKind = "calving", lang?: string): ConvState {
  return { step: "ringing", retries: 0, buttonsOnly: false, answers: {}, script: kind, lang: callLang(lang) };
}

/** Names passed in must already be in the call's language (see lib/names.ts). */
export function start(ctx: { labourerName: string; cowName: string; labourerLocal?: string | null; cowLocal?: string | null; script?: ScriptKind; lang?: string }): Reply {
  const kind = ctx.script ?? "calving";
  const lang = callLang(ctx.lang);
  const P = pack(kind, lang);
  const state: ConvState = { step: "q1", retries: 0, buttonsOnly: false, answers: {}, script: kind, lang };
  const lab = ctx.labourerLocal || ctx.labourerName;
  const cow = ctx.cowLocal || ctx.cowName;
  // the Hindi opening keeps its own Devanagari lookup for plain names
  const first = lang === "hi" ? opening(ctx.labourerName, ctx.cowName, { labourer: ctx.labourerLocal, cow: ctx.cowLocal }) : P.opening(lab, cow);
  const firstLine = kind === "check" && lang === "hi" ? check.opening(ctx.labourerName, ctx.cowName, { labourer: ctx.labourerLocal, cow: ctx.cowLocal }) : first;
  return { state, say: [firstLine, P.questions.q1.ask], done: false };
}

function next(step: QuestionId, answers: Answers, kind: ScriptKind = "calving"): QuestionId | "done" {
  if (kind === "check") return step === "q1" ? "q2" : step === "q2" ? "q3" : step === "q3" ? "q4" : "done";
  switch (step) {
    case "q1":
      return "q2";
    case "q2":
      return answers.q2 === "yes" ? "q3" : "q4";
    case "q3":
      return "q4";
    case "q4":
      return "done";
  }
}

/**
 * Apply one labourer answer.
 * @param input  raw transcript (voice) or a button value "yes" | "no" | "unknown"
 */
export function turn(prev: ConvState, input: { text: string; source: "voice" | "button" }): Reply {
  if (prev.step === "ringing" || prev.step === "done") {
    return { state: prev, say: [], done: prev.step === "done" };
  }
  const step = prev.step;
  const kind = prev.script ?? "calving";
  const P = pack(kind, prev.lang);
  const base = { buttonsOnly: false, script: kind, lang: callLang(prev.lang) };

  let parsed: Parsed;
  if (input.source === "button") {
    parsed = (["yes", "no", "unknown"] as const).includes(input.text as "yes")
      ? (input.text as Parsed)
      : "unclear";
  } else {
    parsed = parseAnswer(input.text).result;
  }

  if (parsed === "unclear") {
    const retries = prev.retries + 1;
    if (retries > MAX_RETRIES) {
      return {
        state: { ...prev, retries, buttonsOnly: true },
        say: [P.useButtons, P.questions[step].simpler],
        done: false,
        parsed,
      };
    }
    return { state: { ...prev, retries }, say: [P.questions[step].simpler], done: false, parsed };
  }

  const answers: Answers = { ...prev.answers, [step]: parsed };

  if (parsed === "unknown") {
    // Never guess. Mark remaining questions not asked, give first aid, call the vet.
    const state: ConvState = { ...base, step: "done", retries: 0, answers, outcome: "escalated_unknown" };
    return { state, say: [P.escalateUnknown, P.closing], done: true, parsed };
  }

  if (kind === "calving" && step === "q2" && parsed !== "yes") answers.q3 = "not_asked";

  const n = next(step, answers, kind);
  if (n === "done") {
    const state: ConvState = { ...base, step: "done", retries: 0, answers, outcome: "completed" };
    return { state, say: [P.closing], done: true, parsed };
  }
  return { state: { ...base, step: n, retries: 0, answers }, say: [P.questions[n].ask], done: false, parsed };
}

/** The line(s) the cow should be saying right now — used when the call screen reloads. */
export function currentPrompt(state: ConvState): Line | null {
  if (state.step === "ringing" || state.step === "done") return null;
  const P = pack(state.script, state.lang);
  return state.retries > 0 ? P.questions[state.step].simpler : P.questions[state.step].ask;
}

/** The questions of a call in English, for the AI agent's brief. */
export function questionsEn(kind: ScriptKind = "calving"): { id: QuestionId; text: string }[] {
  return Object.entries(PACKS.en[kind].questions).map(([id, q]) => ({ id: id as QuestionId, text: q.ask.en }));
}
