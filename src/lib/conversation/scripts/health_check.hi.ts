// Health check the VET asks for, Hindi. The cow speaks in first person, as in every call.
// Used when Dr. asks the labourer to look at a cow that is not about to calve.
//
// TODO(vet-review): a practising vet must confirm these lines. Safety rules as for
// calving: never diagnose, never name medicines, only observe and keep her comfortable.
import type { Line, Question, QuestionId } from "./calving_trouble.hi";
import { NAME_HI } from "./calving_trouble.hi";

const hiName = (n: string) => NAME_HI[n] ?? n;

export const opening = (labourer: string, cow: string, local: { labourer?: string | null; cow?: string | null } = {}): Line => ({
  hi: `${local.labourer || hiName(labourer)}, मैं ${local.cow || hiName(cow)} बोल रही हूँ। डॉक्टर साहब ने पूछा है कि मैं ठीक हूँ या नहीं। ज़रा मुझे देख कर बताओ।`,
  roman: `${labourer}, main ${cow} bol rahi hoon. Doctor sahab ne poocha hai ki main theek hoon ya nahi. Zara mujhe dekh kar batao.`,
  en: `${labourer}, this is ${cow}. The doctor wants to know if I am alright. Please look at me and tell.`,
});

export const questions: Record<QuestionId, Question> = {
  q1: {
    id: "q1",
    ask: { hi: "क्या मैं ठीक से खा रही हूँ और जुगाली कर रही हूँ?", roman: "Kya main theek se kha rahi hoon aur jugaali kar rahi hoon?", en: "Am I eating properly and chewing cud?" },
    simpler: { hi: "मैं खाना खा रही हूँ क्या? हाँ या नहीं बोलो।", roman: "Main khana kha rahi hoon kya? Haan ya nahi bolo.", en: "Am I eating? Say yes or no." },
  },
  q2: {
    id: "q2",
    ask: { hi: "क्या मैं लंगड़ा रही हूँ, या ठीक से चल नहीं पा रही?", roman: "Kya main langda rahi hoon, ya theek se chal nahi pa rahi?", en: "Am I limping, or unable to walk properly?" },
    simpler: { hi: "मैं लंगड़ा रही हूँ क्या? हाँ या नहीं बोलो।", roman: "Main langda rahi hoon kya? Haan ya nahi bolo.", en: "Am I limping? Say yes or no." },
  },
  q3: {
    id: "q3",
    ask: { hi: "क्या मेरी नाक या आँखों से कुछ बह रहा है?", roman: "Kya meri naak ya aankhon se kuch beh raha hai?", en: "Is anything running from my nose or eyes?" },
    simpler: { hi: "नाक या आँख से पानी बह रहा है क्या? हाँ या नहीं बोलो।", roman: "Naak ya aankh se paani beh raha hai kya? Haan ya nahi bolo.", en: "Is water running from my nose or eyes? Say yes or no." },
  },
  q4: {
    id: "q4",
    ask: { hi: "क्या मेरा पेट फूला हुआ लग रहा है?", roman: "Kya mera pet phoola hua lag raha hai?", en: "Does my belly look swollen?" },
    simpler: { hi: "मेरा पेट फूला है क्या? हाँ या नहीं बोलो।", roman: "Mera pet phoola hai kya? Haan ya nahi bolo.", en: "Is my belly swollen? Say yes or no." },
  },
};

export const closing: Line = {
  hi: "धन्यवाद। मुझे छाया में रखो और पानी पास में रहने दो। मैं डॉक्टर साहब को अभी बता रही हूँ।",
  roman: "Dhanyavaad. Mujhe chhaaya mein rakho aur paani paas mein rehne do. Main doctor sahab ko abhi bata rahi hoon.",
  en: "Thank you. Keep me in the shade with water nearby. I am telling the doctor right now.",
};
