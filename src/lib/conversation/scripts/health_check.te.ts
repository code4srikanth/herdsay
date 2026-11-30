// Vet-requested health check, Telugu. The cow speaks in first person.
// TODO(native-review): a native Telugu speaker and a practising vet must confirm these lines.
import type { Line, Question, QuestionId } from "./calving_trouble.hi";

export const opening = (labourer: string, cow: string): Line => ({
  hi: `${labourer}, నేను ${cow} ని మాట్లాడుతున్నాను. నేను బాగున్నానో లేదో డాక్టర్ గారు అడిగారు. కొంచెం నన్ను చూసి చెప్పు.`,
  roman: `${labourer}, nenu ${cow} ni maatlaadutunnaanu. Nenu baagunnaano ledo doctor gaaru adigaaru. Konchem nannu choosi cheppu.`,
  en: `${labourer}, this is ${cow}. The doctor wants to know if I am alright. Please look at me and tell.`,
});

export const questions: Record<QuestionId, Question> = {
  q1: {
    id: "q1",
    ask: { hi: "నేను సరిగ్గా తింటున్నానా, నెమరు వేస్తున్నానా?", roman: "Nenu sariggaa tintunnaanaa, nemaru vestunnaanaa?", en: "Am I eating properly and chewing cud?" },
    simpler: { hi: "నేను మేత తింటున్నానా? అవును లేదా కాదు చెప్పు.", roman: "Nenu meta tintunnaanaa? Avunu leda kaadu cheppu.", en: "Am I eating? Say yes or no." },
  },
  q2: {
    id: "q2",
    ask: { hi: "నేను కుంటుతున్నానా, సరిగ్గా నడవలేకపోతున్నానా?", roman: "Nenu kuntutunnaanaa, sariggaa nadavalekapotunnaanaa?", en: "Am I limping, or unable to walk properly?" },
    simpler: { hi: "నేను కుంటుతున్నానా? అవును లేదా కాదు చెప్పు.", roman: "Nenu kuntutunnaanaa? Avunu leda kaadu cheppu.", en: "Am I limping? Say yes or no." },
  },
  q3: {
    id: "q3",
    ask: { hi: "నా ముక్కు నుండి గానీ కళ్ల నుండి గానీ ఏమైనా కారుతోందా?", roman: "Naa mukku nundi gaanee kalla nundi gaanee emainaa kaarutondaa?", en: "Is anything running from my nose or eyes?" },
    simpler: { hi: "ముక్కు లేదా కళ్ల నుండి నీరు కారుతోందా? అవును లేదా కాదు చెప్పు.", roman: "Mukku leda kalla nundi neeru kaarutondaa? Avunu leda kaadu cheppu.", en: "Is water running from my nose or eyes? Say yes or no." },
  },
  q4: {
    id: "q4",
    ask: { hi: "నా పొట్ట ఉబ్బినట్టు కనిపిస్తోందా?", roman: "Naa potta ubbinattu kanipistondaa?", en: "Does my belly look swollen?" },
    simpler: { hi: "నా పొట్ట ఉబ్బిందా? అవును లేదా కాదు చెప్పు.", roman: "Naa potta ubbindaa? Avunu leda kaadu cheppu.", en: "Is my belly swollen? Say yes or no." },
  },
};

export const closing: Line = {
  hi: "ధన్యవాదాలు. నన్ను నీడలో ఉంచు, దగ్గర్లో నీళ్లు ఉండనివ్వు. నేను ఇప్పుడే డాక్టర్ గారికి చెబుతున్నాను.",
  roman: "Dhanyavaadaalu. Nannu needalo unchu, daggarlo neellu undanivvu. Nenu ippude doctor gaariki chebutunnaanu.",
  en: "Thank you. Keep me in the shade with water nearby. I am telling the doctor right now.",
};
