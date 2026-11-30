// Pre-written vet summary templates, filled with the labourer's answers.
// No LLM: deterministic, works offline, and every word can be reviewed in advance.
//
// TODO(native-review): a native Telugu speaker must review every Telugu string below
// before the demo. Hindi strings: see scripts/calving_trouble.hi.ts.

import type { QuestionId } from "../conversation/scripts/calving_trouble.hi";

export type AnswerValue = "yes" | "no" | "unknown" | "not_asked";
export type Answers = Partial<Record<QuestionId, AnswerValue>>;

export type SummaryInput = {
  cowName: string;
  breed: string;
  labourerName: string;
  answers: Answers;
  outcome: "completed" | "escalated_unknown" | "missed";
  script?: "calving" | "check";
};

export type SummaryLang = "te" | "en" | "hi";
type Lang = SummaryLang;

const T = {
  hi: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — ब्याने में दिक्कत, तुरंत`,
    labels: {
      q1: "बार बार उठ-बैठ रही है",
      q2: "पानी की थैली दिख रही है",
      q3: "थैली दिखे आधे घंटे से ज़्यादा हुआ",
      q4: "बच्चे के पैर या सिर दिख रहे हैं",
    } as Record<QuestionId, string>,
    answer: { yes: "हाँ", no: "नहीं", unknown: "पता नहीं", not_asked: "नहीं पूछा" } as Record<AnswerValue, string>,
    unknownNote: (lab: string) => `${lab} पक्का नहीं बता पाए — पहुँचकर खुद जाँचें।`,
    missed: (lab: string) => `${lab} ने कॉल नहीं उठाई — उन्हें अभी सीधे फ़ोन करें।`,
    action: "कार्रवाई: तुरंत जाकर देखें।",
    reportedBy: (lab: string) => `जानकारी दी: ${lab} (Herdsay वॉइस कॉल)`,
  },
  te: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — ప్రసవ సమస్య, అత్యవసరం`,
    labels: {
      q1: "పదే పదే లేచి కూర్చుంటోంది",
      q2: "నీటి సంచి కనిపిస్తోంది",
      q3: "నీటి సంచి కనిపించి అరగంట కంటే ఎక్కువైంది",
      q4: "దూడ కాళ్లు లేదా తల కనిపిస్తున్నాయి",
    } as Record<QuestionId, string>,
    answer: { yes: "అవును", no: "లేదు", unknown: "తెలియదు", not_asked: "అడగలేదు" } as Record<AnswerValue, string>,
    unknownNote: (lab: string) => `${lab} నిర్ధారించలేకపోయారు — చేరుకున్నాక స్వయంగా పరీక్షించండి.`,
    missed: (lab: string) => `${lab} కాల్‌కు స్పందించలేదు — వెంటనే ఆయనకు నేరుగా ఫోన్ చేయండి.`,
    action: "చర్య: వెంటనే వెళ్లి చూడండి.",
    reportedBy: (lab: string) => `సమాచారం ఇచ్చినవారు: ${lab} (Herdsay వాయిస్ కాల్)`,
  },
  en: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — Calving trouble, URGENT`,
    labels: {
      q1: "Restless, getting up and down",
      q2: "Water bag visible",
      q3: "Water bag visible for more than 30 min",
      q4: "Calf's legs or head visible",
    } as Record<QuestionId, string>,
    answer: { yes: "Yes", no: "No", unknown: "Don't know", not_asked: "Not asked" } as Record<AnswerValue, string>,
    unknownNote: (lab: string) => `${lab} could not confirm — examine on arrival.`,
    missed: (lab: string) => `${lab} did not answer the call — phone him directly now.`,
    action: "Action: Visit immediately.",
    reportedBy: (lab: string) => `Reported by: ${lab} (Herdsay voice call)`,
  },
};

// Vet-requested health check: different questions, title and action.
const CHECK = {
  hi: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — आपकी माँगी हुई स्वास्थ्य जाँच`,
    labels: { q1: "ठीक से खा रही है, जुगाली कर रही है", q2: "लंगड़ा रही है", q3: "नाक या आँख से कुछ बह रहा है", q4: "पेट फूला हुआ है" } as Record<QuestionId, string>,
    action: "कार्रवाई: जवाब देखकर तय करें।",
  },
  te: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — మీరు అడిగిన ఆరోగ్య పరిశీలన`,
    labels: { q1: "సరిగ్గా తింటోంది, నెమరు వేస్తోంది", q2: "కుంటుతోంది", q3: "ముక్కు లేదా కళ్ల నుండి స్రావం", q4: "కడుపు ఉబ్బినట్టు ఉంది" } as Record<QuestionId, string>,
    action: "చర్య: సమాధానాలు చూసి నిర్ణయించండి.",
  },
  en: {
    title: (cow: string, breed: string) => `${cow} (${breed}) — Health check you asked for`,
    labels: { q1: "Eating and chewing cud", q2: "Limping", q3: "Discharge from nose or eyes", q4: "Belly swollen" } as Record<QuestionId, string>,
    action: "Action: Review the answers and decide.",
  },
};

const ORDER: QuestionId[] = ["q1", "q2", "q3", "q4"];

// Names in Telugu script for the Telugu summary (breed names stay in English, as vets use them).
const NAME_TE: Record<string, string> = {
  Gauri: "గౌరి",
  Lakshmi: "లక్ష్మి",
  Nandini: "నందిని",
  Kamdhenu: "కామధేను",
  Ramu: "రాము",
  Bikash: "బికాష్",
  Sujoy: "సుజోయ్",
  Suresh: "సురేష్",
};

import { NAME_LOCAL } from "../names";

export function buildSummary(raw: SummaryInput, lang: Lang): string {
  const t = raw.script === "check" ? { ...T[lang], ...CHECK[lang] } : T[lang];
  const tr = (n: string) => (lang === "en" ? n : NAME_LOCAL[lang]?.[n] ?? NAME_TE[n] ?? n);
  const input = { ...raw, cowName: tr(raw.cowName), labourerName: tr(raw.labourerName) };
  const lines: string[] = [t.title(input.cowName, input.breed)];
  if (input.outcome === "missed") {
    lines.push(t.missed(input.labourerName));
  } else {
    for (const q of ORDER) {
      const a = input.answers[q] ?? "not_asked";
      lines.push(`• ${t.labels[q]}: ${t.answer[a]}`);
    }
    if (input.outcome === "escalated_unknown") lines.push(t.unknownNote(input.labourerName));
    lines.push(t.reportedBy(input.labourerName));
  }
  lines.push(t.action);
  return lines.join("\n");
}
