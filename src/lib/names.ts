// Names as they should be spoken / shown in a given language.
export const NAME_LOCAL: Record<string, Record<string, string>> = {
  hi: { Gauri: "गौरी", Lakshmi: "लक्ष्मी", Nandini: "नंदिनी", Kamdhenu: "कामधेनु", Ramu: "रामू", Bikash: "बिकाश", Sujoy: "सुजय", Suresh: "सुरेश" },
  te: { Gauri: "గౌరి", Lakshmi: "లక్ష్మి", Nandini: "నందిని", Kamdhenu: "కామధేను", Ramu: "రాము", Bikash: "బికాష్", Sujoy: "సుజోయ్", Suresh: "సురేష్" },
};

/** Script of a stored local name, so we only use it when it matches the call's language. */
const SCRIPT_RE: Record<string, RegExp> = { hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/ };

export function spokenName(name: string, local: string | null | undefined, lang: string): string {
  if (local && SCRIPT_RE[lang]?.test(local)) return local;
  return NAME_LOCAL[lang]?.[name] ?? name;
}
