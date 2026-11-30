// Yes / no / don't-know parser for labourer answers. The cow asks in Hindi, but the labourer
// may answer in any language: Hindi, Hinglish, English, Telugu, Bengali, Odia, Tamil, Kannada,
// Marathi, Gujarati, Punjabi, Malayalam — in their own script or romanised.
//
// Returns:
//   "yes"     – clear yes
//   "no"      – clear no
//   "unknown" – labourer says they don't know / didn't check. Never guessed.
//               The conversation escalates straight to the vet.
//   "unclear" – nothing usable (noise, unrelated words). Ask again in simpler words.
//
// Order matters (this fixes the bug in the original spec, where "hai" counted as yes
// so "nahi hai" became YES and "pata nahi" became NO):
//   1. "don't know" phrases first    ("pata nahi"  → unknown)
//   2. negation next                 ("nahi hai", "ji nahi" → no)
//   3. yes words / restatement last  ("haan", "dikh raha hai" → yes)

export type Parsed = "yes" | "no" | "unknown" | "unclear";

const DONT_KNOW_PHRASES = [
  // Hindi / Hinglish (romanised)
  "pata nahi", "pata nahin", "pata nai", "nahi pata", "nahin pata", "patani", "pta nahi",
  "malum nahi", "maloom nahi", "malum nahin", "maloom nahin", "nahi malum", "nahi maloom",
  "dekha nahi", "dekha nahin", "nahi dekha", "nahin dekha", "dekhna padega",
  "pakka nahi", "pakka nahin", "shayad", "sayad", "ho sakta hai",
  // Bengali / Odia speakers falling back to their own language
  "jani na", "jaani na", "jane na", "jaane na", "jani nahi", "janena", "jani nahin",
  // English
  "don't know", "dont know", "not sure", "maybe",
  // Devanagari
  "पता नहीं", "पता नही", "नहीं पता", "नही पता", "मालूम नहीं", "मालूम नही", "नहीं मालूम",
  "देखा नहीं", "देखा नही", "नहीं देखा", "पक्का नहीं", "शायद", "हो सकता है", "जानी ना",
  // English (more)
  "no idea", "i don't know", "i dont know", "not known", "can't say", "cant say", "can't see", "cant see", "didn't check", "didnt check",
  // Telugu
  "తెలియదు", "తెలీదు", "teliyadu", "teliyadhu", "teledu", "telidu",
  // Bengali
  "জানি না", "জানিনা", "জানি নে", "বলতে পারব না",
  // Odia
  "ଜାଣିନି", "ଜାଣି ନାହିଁ", "ଜାଣେନା", "janini", "jani nahi",
  // Tamil
  "தெரியாது", "theriyadhu", "theriyathu", "teriyadu",
  // Kannada
  "ಗೊತ್ತಿಲ್ಲ", "gottilla", "gotilla",
  // Marathi
  "माहित नाही", "माहीत नाही", "mahit nahi", "maahit nahi", "ठाऊक नाही", "thauk nahi",
  // Gujarati
  "ખબર નથી", "khabar nathi", "khabar nai",
  // Punjabi
  "ਪਤਾ ਨਹੀਂ", "ਪਤਾ ਨਹੀ",
  // Malayalam
  "അറിയില്ല", "ariyilla", "ariyila",
];

const STRONG_NO = new Set([
  "nahi", "nahin", "nahee", "nai", "nahiin", "no", "nope", "mat", "not", "never", "नो",
  "नहीं", "नही", "मत",
  // Telugu: kaadu (it isn't) / ledu (not there)
  "కాదు", "లేదు", "లేవు", "kaadu", "kadu", "ledu", "ledhu", "levu",
  // Bengali
  "নাহ", "নেই", "nei",
  // Odia
  "ନା", "ନାହିଁ", "ନାଇଁ", "nahin",
  // Tamil / Kannada / Malayalam: illa / illai
  "இல்லை", "இல்ல", "ಇಲ್ಲ", "ഇല്ല", "illa", "illai", "illae", "alla",
  // Marathi
  "नाही", "naahi",
  // Gujarati
  "ના", "નથી", "nathi",
  // Punjabi
  "ਨਹੀਂ", "ਨਹੀ", "ਨਾ",
]);

// "na" / "ना" / "न" is a no, EXCEPT as a trailing tag after a yes word ("haan na" = yes).
const WEAK_NO = new Set(["na", "naa", "ना", "न", "না"]);

const YES_WORDS = new Set([
  "haan", "han", "haa", "ha", "haanji", "hanji", "ji", "jee", "yes", "yeah", "ya",
  "bilkul", "sahi", "hya", "hyan", "ho",
  "हां", "हा", "जी", "हांजी", "बिल्कुल", "सही",
  // English
  "yep", "yup", "correct", "right", "true", "sure", "absolutely", "यस", "येस",
  // Telugu
  "అవును", "ఔను", "అవునండి", "avunu", "aunu", "avnu", "avunandi", "undi", "ఉంది",
  // Bengali
  "হ্যাঁ", "হ্যা", "হাঁ", "হা", "hyan", "hae", "hain", "ঠিক",
  // Odia
  "ହଁ", "ହଁ", "ହଉ", "han", "hau",
  // Tamil
  "ஆமா", "ஆமாம்", "aama", "aamaa", "aamam", "amam",
  // Kannada
  "ಹೌದು", "howdu", "haudu",
  // Marathi
  "हो", "होय", "hoy",
  // Gujarati
  "હા", "હાં", "haa",
  // Punjabi
  "ਹਾਂ", "ਹਾਂਜੀ", "ਜੀ",
  // Malayalam
  "അതെ", "ഉണ്ട്", "athe", "ate", "undu",
]);

// Affirmative restatement ("dikh raha hai", "ho gaya", Bhojpuri "ba").
// Only counts when there is NO negation anywhere in the answer.
const AFFIRM_VERBS = new Set([
  "hai", "hain", "raha", "rahi", "rahe", "gaya", "gayi", "gaye", "hua", "hui", "ba", "baa",
  "है", "हैं", "रहा", "रही", "रहे", "गया", "गई", "गयी", "हुआ", "हुई", "बा",
]);

export function normalize(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFC")
    .replace(/ँ/g, "ं") // chandrabindu ँ → anusvara ं  (हाँ → हां)
    .replace(/[।॥.,!?;:"()[\]{}|/\\]+/g, " ") // । ॥ and punctuation
    .replace(/\s+/g, " ")
    .trim();
}

const DONT_KNOW = DONT_KNOW_PHRASES.map(normalize);

export function parseAnswer(text: string): { result: Parsed; reason: string } {
  const t = normalize(text);
  if (!t) return { result: "unclear", reason: "empty" };

  const padded = ` ${t} `;
  for (const p of DONT_KNOW) {
    if (padded.includes(` ${p} `)) return { result: "unknown", reason: `don't-know phrase "${p}"` };
  }

  const tokens = t.split(" ").filter(Boolean);
  const hasYesWord = tokens.some((w) => YES_WORDS.has(w));

  const strongNo = tokens.find((w) => STRONG_NO.has(w));
  if (strongNo) return { result: "no", reason: `negation "${strongNo}"` };

  const weakIdx = tokens.findIndex((w) => WEAK_NO.has(w));
  if (weakIdx !== -1) {
    const trailingTag = hasYesWord && weakIdx > 0 && weakIdx === tokens.length - 1;
    if (!trailingTag) return { result: "no", reason: `negation "${tokens[weakIdx]}"` };
  }

  const yesWord = tokens.find((w) => YES_WORDS.has(w));
  if (yesWord) return { result: "yes", reason: `yes word "${yesWord}"` };

  const verb = tokens.find((w) => AFFIRM_VERBS.has(w));
  if (verb) return { result: "yes", reason: `affirmative restatement "${verb}"` };

  return { result: "unclear", reason: "no yes/no signal" };
}
