// Calving-trouble call, Hindi. Gauri speaks in first person.
// `hi` (Devanagari) is what the browser / TTS voice speaks — hi-IN voices read Devanagari
// far better than romanised Hindi. `roman` is shown under it for judges and the vet.
//
// TODO(vet-review): a practising vet must confirm Q1–Q4 and the closing first-aid line
// before the demo. Safety rules: never diagnose, never name medicines or doses, never
// instruct pulling the calf or any procedure. Only: clean dry place, calm, keep watching,
// call the vet. When in doubt, call the vet.

export type Line = { hi: string; roman: string; en: string };

export type QuestionId = "q1" | "q2" | "q3" | "q4";

export type Question = {
  id: QuestionId;
  ask: Line;
  simpler: Line; // used on retry when the answer was unclear
};

// Names in Devanagari so the Hindi voice pronounces them naturally.
export const NAME_HI: Record<string, string> = {
  Ramu: "रामू",
  Gauri: "गौरी",
  Lakshmi: "लक्ष्मी",
  Nandini: "नंदिनी",
  Kamdhenu: "कामधेनु",
};
const hiName = (n: string) => NAME_HI[n] ?? n;

export const opening = (labourer: string, cow: string, local: { labourer?: string | null; cow?: string | null } = {}): Line => ({
  hi: `${local.labourer || hiName(labourer)}, मैं ${local.cow || hiName(cow)} बोल रही हूँ। मुझे बहुत बेचैनी हो रही है, और मेरा बच्चा आने वाला है। ज़रा मेरे पास आओ।`,
  roman: `${labourer}, main ${cow} bol rahi hoon. Mujhe bahut bechaini ho rahi hai, aur mera bachcha aane wala hai. Zara mere paas aao.`,
  en: `${labourer}, this is ${cow}. I feel very restless, and my calf is coming. Please come to me.`,
});

export const questions: Record<QuestionId, Question> = {
  q1: {
    id: "q1",
    ask: {
      hi: "क्या मैं बार बार उठ-बैठ रही हूँ?",
      roman: "Kya main baar baar uth-baith rahi hoon?",
      en: "Am I getting up and lying down again and again?",
    },
    simpler: {
      hi: "मैं बार बार खड़ी हो रही हूँ और बैठ रही हूँ क्या? हाँ या नहीं बोलो।",
      roman: "Main baar baar khadi ho rahi hoon aur baith rahi hoon kya? Haan ya nahi bolo.",
      en: "Am I standing up and sitting down again and again? Say yes or no.",
    },
  },
  q2: {
    id: "q2",
    ask: {
      hi: "क्या पानी की थैली दिख रही है?",
      roman: "Kya paani ki thaili dikh rahi hai?",
      en: "Can you see the water bag?",
    },
    simpler: {
      hi: "मेरे पीछे पानी की थैली दिख रही है क्या? हाँ या नहीं बोलो।",
      roman: "Mere peeche paani ki thaili dikh rahi hai kya? Haan ya nahi bolo.",
      en: "Can you see a water bag behind me? Say yes or no.",
    },
  },
  q3: {
    id: "q3",
    ask: {
      hi: "क्या थैली दिखे हुए आधा घंटा से ज़्यादा हो गया है?",
      roman: "Kya thaili dikhe hue aadha ghanta se zyada ho gaya hai?",
      en: "Has it been more than half an hour since the water bag appeared?",
    },
    simpler: {
      hi: "थैली दिखे आधा घंटा हो गया क्या? हाँ या नहीं बोलो।",
      roman: "Thaili dikhe aadha ghanta ho gaya kya? Haan ya nahi bolo.",
      en: "Has it been half an hour since the bag appeared? Say yes or no.",
    },
  },
  q4: {
    id: "q4",
    ask: {
      hi: "क्या बच्चे के पैर या सिर दिख रहा है?",
      roman: "Kya bachche ke pair ya sar dikh raha hai?",
      en: "Can you see the calf's legs or head?",
    },
    simpler: {
      hi: "बच्चे का पैर या सिर बाहर दिख रहा है क्या? हाँ या नहीं बोलो।",
      roman: "Bachche ka pair ya sar bahar dikh raha hai kya? Haan ya nahi bolo.",
      en: "Can you see the calf's leg or head outside? Say yes or no.",
    },
  },
};

export const useButtons: Line = {
  hi: "हरा बटन दबाओ तो हाँ। लाल बटन दबाओ तो नहीं।",
  roman: "Hara button dabao to haan. Laal button dabao to nahi.",
  en: "Press the green button for yes. Press the red button for no.",
};

// Labourer doesn't know → stop asking, give first aid, escalate to the vet.
export const escalateUnknown: Line = {
  hi: "कोई बात नहीं, मैं समझ गई।",
  roman: "Koi baat nahi, main samajh gayi.",
  en: "That's alright, I understand.",
};

export const closing: Line = {
  hi: "मुझे साफ़ और सूखी जगह पर रहने दो। आस पास ज़्यादा लोग न हों। बच्चे को खुद मत खींचना। मैं डॉक्टर साहब को अभी बुला रही हूँ।",
  roman:
    "Mujhe saaf aur sukhi jagah par rehne do. Aas paas zyada log na hon. Bachche ko khud mat kheenchna. Main doctor sahab ko abhi bula rahi hoon.",
  en: "Keep me in a clean, dry place. Don't let many people crowd around. Do not pull the calf yourself. I am calling the doctor right now.",
};
