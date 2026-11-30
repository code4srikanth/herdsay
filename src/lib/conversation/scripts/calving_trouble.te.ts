// Calving-trouble call, Telugu. The cow speaks in first person.
// `hi` holds the line in the call's own script (here Telugu) — the field name is kept
// from the first (Hindi) script so every language shares one Line type.
//
// TODO(native-review): a native Telugu speaker and a practising vet must confirm these
// lines before the demo. Same safety rules as the Hindi script.
import type { Line, Question, QuestionId } from "./calving_trouble.hi";

export const opening = (labourer: string, cow: string): Line => ({
  hi: `${labourer}, నేను ${cow} ని మాట్లాడుతున్నాను. నాకు చాలా అశాంతిగా ఉంది, నా దూడ పుట్టబోతోంది. కొంచెం నా దగ్గరికి రా.`,
  roman: `${labourer}, nenu ${cow} ni maatlaadutunnaanu. Naaku chaala ashaantigaa undi, naa dooda puttabotondi. Konchem naa daggariki raa.`,
  en: `${labourer}, this is ${cow}. I feel very restless, and my calf is coming. Please come to me.`,
});

export const questions: Record<QuestionId, Question> = {
  q1: {
    id: "q1",
    ask: { hi: "నేను మాటిమాటికీ లేచి కూర్చుంటున్నానా?", roman: "Nenu maatimaatikee lechi koorchuntunnaanaa?", en: "Am I getting up and lying down again and again?" },
    simpler: { hi: "నేను పదే పదే లేస్తున్నానా, కూర్చుంటున్నానా? అవును లేదా కాదు చెప్పు.", roman: "Nenu pade pade lestunnaanaa, koorchuntunnaanaa? Avunu leda kaadu cheppu.", en: "Am I standing up and sitting down again and again? Say yes or no." },
  },
  q2: {
    id: "q2",
    ask: { hi: "నీటి సంచి కనిపిస్తోందా?", roman: "Neeti sanchi kanipistondaa?", en: "Can you see the water bag?" },
    simpler: { hi: "నా వెనకాల నీటి సంచి కనిపిస్తోందా? అవును లేదా కాదు చెప్పు.", roman: "Naa venakaala neeti sanchi kanipistondaa? Avunu leda kaadu cheppu.", en: "Can you see a water bag behind me? Say yes or no." },
  },
  q3: {
    id: "q3",
    ask: { hi: "నీటి సంచి కనిపించి అరగంట కంటే ఎక్కువైందా?", roman: "Neeti sanchi kanipinchi aragnata kante ekkuvaindaa?", en: "Has it been more than half an hour since the water bag appeared?" },
    simpler: { hi: "సంచి కనిపించి అరగంట అయిందా? అవును లేదా కాదు చెప్పు.", roman: "Sanchi kanipinchi aragnata ayindaa? Avunu leda kaadu cheppu.", en: "Has it been half an hour since the bag appeared? Say yes or no." },
  },
  q4: {
    id: "q4",
    ask: { hi: "దూడ కాళ్లు గానీ తల గానీ కనిపిస్తున్నాయా?", roman: "Dooda kaallu gaanee tala gaanee kanipistunnaayaa?", en: "Can you see the calf's legs or head?" },
    simpler: { hi: "దూడ కాలు లేదా తల బయటకు కనిపిస్తోందా? అవును లేదా కాదు చెప్పు.", roman: "Dooda kaalu leda tala bayataku kanipistondaa? Avunu leda kaadu cheppu.", en: "Can you see the calf's leg or head outside? Say yes or no." },
  },
};

export const useButtons: Line = {
  hi: "ఆకుపచ్చ బటన్ నొక్కితే అవును. ఎరుపు బటన్ నొక్కితే కాదు.",
  roman: "Aakupachcha button nokkite avunu. Erupu button nokkite kaadu.",
  en: "Press the green button for yes. Press the red button for no.",
};

export const escalateUnknown: Line = { hi: "పర్వాలేదు, నాకు అర్థమైంది.", roman: "Parvaaledu, naaku arthamaindi.", en: "That's alright, I understand." };

export const closing: Line = {
  hi: "నన్ను శుభ్రమైన, పొడి చోట ఉండనివ్వు. చుట్టూ ఎక్కువ మంది లేకుండా చూడు. దూడను నువ్వే లాగకు. నేను ఇప్పుడే డాక్టర్ గారిని పిలుస్తున్నాను.",
  roman: "Nannu shubhramaina, podi chota undanivvu. Chuttoo ekkuva mandi lekundaa choodu. Doodanu nuvve laagaku. Nenu ippude doctor gaarini pilustunnaanu.",
  en: "Keep me in a clean, dry place. Don't let many people crowd around. Do not pull the calf yourself. I am calling the doctor right now.",
};
