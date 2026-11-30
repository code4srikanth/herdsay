"use client";
/* eslint-disable @next/next/no-img-element */
// Labourer call screen. Mobile, voice-first, works without reading:
// the cow speaks Hindi, Ramu answers by voice; huge हाँ / नहीं / पता नहीं buttons as fallback.
// Ringing: her face fills the phone. In call: one question at a time.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, HelpCircle, Mic, Phone, SendHorizontal, Stethoscope, X } from "lucide-react";
import { CowAvatar, CowPortrait, IMG, Logo } from "./brand";
import {
  abortListening,
  browserSttAvailable,
  ensureMic,
  listenBrowser,
  listenWispr,
  loadVoice,
  speak,
  stopSpeaking,
  unlockSpeech,
  type Heard,
} from "./voice";
import { startRinging, stopRinging, unlockAudio } from "./ringtone";

type Line = { hi: string; roman: string; en: string };
type Reply = { say: Line[]; done: boolean; parsed?: string; buttonsOnly: boolean };
type CallInfo = {
  id: string;
  language: string;
  status: "RINGING" | "IN_PROGRESS" | "COMPLETED" | "MISSED";
  cow: { name: string; breed: string; colour: string; photoUrl: string | null; nameLocal: string | null };
  labourer: { name: string; nameLocal: string | null };
  buttonsOnly: boolean;
  prompt: Line | null;
  turns: { speaker: "COW" | "LABOURER"; text: string; textRoman: string | null; parsed: string | null }[];
};
type Bubble = { who: "cow" | "me"; hi: string; roman?: string | null; en?: string | null; parsed?: string | null };
export type AnswerLang = { code: string; bcp47: string; label: string };
type Phase = "loading" | "ringing" | "speaking" | "listening" | "thinking" | "buttons" | "ended" | "missed" | "error";
type Answer = "yes" | "no" | "unknown";

/** Everything the phone shows, in the call's language (the vet's language). */
const UI: Record<string, { speak: string; cowSpeaking: (c: string) => string; pressBelow: string; yes: string; no: string; unknown: string; missed: string; thanks: (l: string) => string; vetTold: string; vetComing: string; notHeard: string; notFound: string; typeHint: string }> = {
  hi: {
    speak: "बोलिए…",
    cowSpeaking: (c) => `${c} बोल रही है…`,
    pressBelow: "नीचे बटन दबाइए",
    yes: "हाँ",
    no: "नहीं",
    unknown: "पता नहीं",
    missed: "कॉल छूट गई",
    thanks: (l) => `धन्यवाद, ${l}`,
    vetTold: "डॉक्टर साहब को बता दिया गया है",
    vetComing: "डॉक्टर साहब आ रहे हैं",
    notHeard: "(कुछ सुनाई नहीं दिया)",
    notFound: "कॉल नहीं मिली",
    typeHint: "लिखिए, या Wispr Flow से बोलिए",
  },
  en: {
    speak: "Speak now…",
    cowSpeaking: (c) => `${c} is speaking…`,
    pressBelow: "Press a button below",
    yes: "Yes",
    no: "No",
    unknown: "Don't know",
    missed: "Call missed",
    thanks: (l) => `Thank you, ${l}`,
    vetTold: "The doctor has been told",
    vetComing: "The doctor is coming",
    notHeard: "(didn't hear anything)",
    notFound: "Call not found",
    typeHint: "Type, or speak with Wispr Flow",
  },
  te: {
    speak: "మాట్లాడండి…",
    cowSpeaking: (c) => `${c} మాట్లాడుతోంది…`,
    pressBelow: "కింద బటన్ నొక్కండి",
    yes: "అవును",
    no: "కాదు",
    unknown: "తెలియదు",
    missed: "కాల్ మిస్ అయింది",
    thanks: (l) => `ధన్యవాదాలు, ${l}`,
    vetTold: "డాక్టర్ గారికి తెలియజేశాం",
    vetComing: "డాక్టర్ గారు వస్తున్నారు",
    notHeard: "(ఏమీ వినిపించలేదు)",
    notFound: "కాల్ దొరకలేదు",
    typeHint: "టైప్ చేయండి, లేదా Wispr Flow తో మాట్లాడండి",
  },
};

const QUESTIONS = 4; // calving_trouble.hi: q1–q4 (q3 only if q2 = yes)
const DOT: Record<string, string> = { yes: "#16A34A", no: "#DC2626", unknown: "#B4AE9F" };

/** The labourer's phone during one call. Rendered inside the phone on the page; `onDone` returns it to the lock screen. */
export function CallScreen({
  callId,
  debug = false,
  onDone,
  serverStatus,
  answerLang,
  onHeard,
  onHangUp,
}: {
  callId: string;
  debug?: boolean;
  onDone?: () => void;
  serverStatus?: string;
  /** the language the person answering will speak in */
  answerLang?: AnswerLang;
  /** each answer: what was heard, by which engine, how fast */
  onHeard?: (h: { text: string; provider: string; ms?: number }) => void;
  /** the person cut the call: the phone goes away */
  onHangUp?: () => void;
}) {
  const hangRef = useRef(onHangUp);
  hangRef.current = onHangUp;
  const langRef = useRef(answerLang);
  langRef.current = answerLang;
  const heardRef = useRef(onHeard);
  heardRef.current = onHeard;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [call, setCall] = useState<CallInfo | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [stt, setStt] = useState<"wispr" | "browser" | "buttons">("browser");
  const [voiceName, setVoiceName] = useState<string | null | undefined>(undefined);
  const [notes, setNotes] = useState<string[]>([]);
  const [latencies, setLatencies] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [pressed, setPressed] = useState<Answer | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const pendingT0 = useRef<number | null>(null);
  const sttRef = useRef(stt);
  sttRef.current = stt;
  const langCode = useRef("hi");

  // ── AI agent call (ElevenLabs voice, Meta brief). `null` = scripted call.
  type AgentSession = {
    endSession: () => Promise<void>;
    sendUserMessage: (t: string) => void;
    setMicMuted: (m: boolean) => void;
    getId: () => string;
  };
  const agentRef = useRef<AgentSession | null>(null);
  const [agentMode, setAgentMode] = useState(false);
  const liveLines = useRef<{ role: "agent" | "user"; text: string; via?: "voice" | "wispr" | "button" }[]>([]);
  const finishing = useRef(false);
  const [typed, setTyped] = useState("");

  const finishAgent = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    const s = agentRef.current;
    agentRef.current = null;
    let conversationId: string | null = null;
    try {
      conversationId = s?.getId() ?? null;
      await s?.endSession();
    } catch {
      /* already closed */
    }
    if (alive.current) setPhase("thinking");
    await fetch(`/api/calls/${callId}/agent/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, lines: liveLines.current }),
    }).catch(() => {});
    if (alive.current) setPhase("ended");
  }, [callId]);

  async function startAgent(r: { signedUrl: string; brief: { prompt: string; firstMessage: string; language: string } }) {
    const { Conversation } = await import("@elevenlabs/client");
    setAgentMode(true);
    const add = (role: "agent" | "user", text: string, via?: "voice" | "wispr" | "button") => {
      liveLines.current.push({ role, text, via });
      setBubbles((b) => [...b, role === "agent" ? { who: "cow", hi: text } : { who: "me", hi: text }]);
    };
    const session = await Conversation.startSession({
      signedUrl: r.signedUrl,
      connectionType: "websocket",
      overrides: { agent: { prompt: { prompt: r.brief.prompt }, firstMessage: r.brief.firstMessage, language: r.brief.language } },
      onMessage: (m: { message: string; source?: string; role?: string }) => {
        const role = m.source === "user" || m.role === "user" ? "user" : "agent";
        const last = liveLines.current[liveLines.current.length - 1];
        if (role === "user" && last?.role === "user" && last.text.trim() === m.message.trim()) return; // our own typed message echoed back
        const text = m.message.replace(/\[[^\]]{1,30}\]\s*/g, "").trim(); // voice tags like [slow]
        if (text) add(role, text, role === "user" ? "voice" : undefined);
      },
      onModeChange: ({ mode }: { mode: string }) => {
        if (alive.current && !finishing.current) setPhase(mode === "speaking" ? "speaking" : "listening");
      },
      onDisconnect: () => void finishAgent(),
      onError: (e: unknown) => note(`Agent: ${String((e as Error)?.message ?? e)}`),
    } as Parameters<typeof Conversation.startSession>[0]);
    agentRef.current = session as unknown as AgentSession;
    (agentRef.current as AgentSession & { add?: typeof add }).add = add;
  }

  function sendToAgent(text: string, via: "wispr" | "button") {
    const s = agentRef.current as (AgentSession & { add?: (r: "user", t: string, v: "wispr" | "button") => void }) | null;
    if (!s || !text.trim()) return;
    s.add?.("user", text.trim(), via);
    s.sendUserMessage(text.trim());
  }

  const note = (n: string) => setNotes((ns) => (ns.includes(n) ? ns : [...ns, n]));

  // ── load call + capabilities
  useEffect(() => {
    alive.current = true;
    (async () => {
      const [cRes, hRes] = await Promise.all([fetch(`/api/calls/${callId}`, { cache: "no-store" }), fetch("/api/health", { cache: "no-store" })]);
      if (!cRes.ok) {
        setPhase("error");
        return;
      }
      const c = (await cRes.json()) as CallInfo;
      const h = (await hRes.json().catch(() => ({}))) as { stt?: string };
      let mode: "wispr" | "browser" | "buttons" = h.stt === "wispr" ? "wispr" : "browser";
      if (mode === "browser" && !browserSttAvailable()) {
        mode = "buttons";
        note("Voice input not supported in this browser — use Chrome. Showing buttons.");
      }
      setStt(mode);
      langCode.current = c.language || "hi";
      const v = await loadVoice(langCode.current);
      setVoiceName(v?.name ?? null);
      if (!v) note(`No ${langCode.current} voice installed — showing the text in large font instead.`);
      setCall(c);
      setBubbles(c.turns.map((t) => (t.speaker === "COW" ? { who: "cow", hi: t.text, roman: t.textRoman } : { who: "me", hi: t.text, parsed: t.parsed })));
      if (c.status === "RINGING") {
        setPhase("ringing");
        startRinging();
      } else if (c.status === "IN_PROGRESS") {
        setPhase(c.buttonsOnly ? "buttons" : "thinking");
      } else setPhase(c.status === "MISSED" ? "missed" : "ended");
    })();
    return () => {
      alive.current = false;
      stopRinging();
      stopSpeaking();
      abortListening();
      void agentRef.current?.endSession().catch(() => {});
    };
  }, [callId]);

  // nobody answered in time: the server marked it MISSED
  useEffect(() => {
    if (serverStatus === "MISSED" && phase === "ringing") {
      stopRinging();
      setPhase("missed");
    }
  }, [serverStatus, phase]);

  // vibrate while ringing, where the device supports it
  useEffect(() => {
    if (phase !== "ringing" || typeof navigator === "undefined" || !navigator.vibrate) return;
    const t = setInterval(() => navigator.vibrate?.([400, 200, 400]), 1600);
    return () => {
      clearInterval(t);
      navigator.vibrate?.(0);
    };
  }, [phase]);

  // call timer
  useEffect(() => {
    if (phase === "loading" || phase === "ringing" || phase === "ended" || phase === "missed" || phase === "error") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // after the call: back to the lock screen
  useEffect(() => {
    if (phase !== "ended" && phase !== "missed" && phase !== "error") return;
    const t = setTimeout(() => doneRef.current?.(), phase === "error" ? 2500 : 4500);
    return () => clearTimeout(t);
  }, [phase]);

  // a new turn for Ramu: clear the last pressed button
  useEffect(() => {
    if (phase === "listening" || phase === "buttons") setPressed(null);
  }, [phase]);

  const play = useCallback(async (lines: Line[]) => {
    for (const l of lines) {
      if (!alive.current) return;
      setBubbles((b) => [...b, { who: "cow", hi: l.hi, roman: l.roman, en: l.en }]);
      setPhase("speaking");
      await speak(l.hi, () => {
        if (pendingT0.current !== null) {
          const ms = Math.round(performance.now() - pendingT0.current);
          pendingT0.current = null;
          setLatencies((x) => [...x, ms]);
        }
      }, langCode.current);
    }
  }, []);

  const listen = useCallback(async () => {
    if (!alive.current) return;
    setPhase("listening");
    setInterim("");
    let h: Heard;
    try {
      const code = langRef.current?.code ?? langCode.current;
      const bcp = langRef.current?.bcp47 ?? `${langCode.current}-IN`;
      h = sttRef.current === "wispr" ? await listenWispr(setSpeaking, 7000, code) : await listenBrowser(setInterim, 8000, bcp);
    } catch (e) {
      note(`Wispr Flow unavailable (${(e as Error).message}) — switched to browser speech recognition.`);
      setStt("browser");
      sttRef.current = "browser";
      h = await listenBrowser(setInterim, 8000, langRef.current?.bcp47 ?? `${langCode.current}-IN`);
    }
    if (h.aborted || !alive.current) return; // a button was pressed instead
    heardRef.current?.({ text: h.text, provider: h.provider, ms: h.ms });
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    await submit({ text: h.text, source: "voice", sttProvider: h.provider, confidence: h.confidence }, h.endedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const afterCow = useCallback(
    async (r: Reply) => {
      if (!alive.current) return;
      if (r.done) {
        setPhase("ended");
        return;
      }
      if (r.buttonsOnly || sttRef.current === "buttons") {
        setPhase("buttons");
        return;
      }
      await listen();
    },
    [listen],
  );

  async function submit(input: { text: string; source: "voice" | "button"; sttProvider?: string; confidence?: number }, t0: number) {
    if (busy.current) return;
    busy.current = true;
    setPhase("thinking");
    setInterim("");
    const u = UI[langCode.current] ?? UI.hi;
    const shown = input.source === "button" ? ({ yes: u.yes, no: u.no, unknown: u.unknown } as Record<string, string>)[input.text] : input.text || u.notHeard;
    setBubbles((b) => [...b, { who: "me", hi: shown }]);
    pendingT0.current = t0;
    let r: Reply;
    try {
      const res = await fetch(`/api/calls/${callId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      r = (await res.json()) as Reply;
    } catch (e) {
      busy.current = false;
      note(`Network problem (${(e as Error).message}). Tap a button to try again.`);
      setPhase("buttons");
      return;
    }
    setBubbles((b) => {
      const copy = [...b];
      for (let i = copy.length - 1; i >= 0; i--)
        if (copy[i].who === "me") {
          copy[i] = { ...copy[i], parsed: r.parsed };
          break;
        }
      return copy;
    });
    busy.current = false;
    await play(r.say);
    await afterCow(r);
  }

  // resume a call that was already in progress (page reload)
  const resumed = useRef(false);
  useEffect(() => {
    if (phase !== "thinking" || !call || call.status !== "IN_PROGRESS" || busy.current || resumed.current) return;
    if (bubbles.length === call.turns.length && call.prompt) {
      resumed.current = true;
      void (async () => {
        await play([call.prompt!]);
        await afterCow({ say: [], done: false, buttonsOnly: call.buttonsOnly });
      })();
    }
  }, [phase, call, bubbles.length, play, afterCow]);

  async function answer() {
    stopRinging();
    unlockAudio();
    unlockSpeech();
    if (stt === "wispr" && !(await ensureMic())) {
      note("Microphone blocked — switched to browser speech recognition.");
      setStt("browser");
      sttRef.current = "browser";
    }
    setPhase("thinking");
    // the AI agent when it is set up; otherwise the scripted call
    const a = await fetch(`/api/calls/${callId}/agent`, { method: "POST" })
      .then((x) => x.json())
      .catch(() => ({ mode: "script" }));
    if (a.mode === "agent") {
      try {
        await startAgent(a);
        return;
      } catch (e) {
        note(`AI agent could not start (${(e as Error).message}) — using the scripted call.`);
        setAgentMode(false);
      }
    }
    const res = await fetch(`/api/calls/${callId}/answer`, { method: "POST" });
    if (!res.ok) {
      setPhase("error");
      return;
    }
    const r = (await res.json()) as Reply;
    await play(r.say);
    await afterCow(r);
  }

  async function hangUp() {
    stopRinging();
    stopSpeaking();
    abortListening();
    alive.current = false;
    const wasRinging = phase === "ringing";
    if (agentRef.current) {
      hangRef.current?.();
      await finishAgent();
      return;
    }
    hangRef.current?.();
    await fetch(`/api/calls/${callId}/decline`, { method: "POST" });
    setPhase(wasRinging ? "missed" : "ended");
  }

  function pressButton(v: Answer) {
    if (agentRef.current) {
      setPressed(v);
      sendToAgent(({ yes: t.yes, no: t.no, unknown: t.unknown } as Record<Answer, string>)[v], "button");
      setTimeout(() => setPressed(null), 600);
      return;
    }
    if (phase !== "listening" && phase !== "buttons") return;
    setPressed(v);
    abortListening();
    void submit({ text: v, source: "button" }, performance.now());
  }

  const cowName = call?.cow.name ?? "";
  const t = UI[call?.language ?? "hi"] ?? UI.hi;
  const cowHi = call?.cow.nameLocal || cowName;
  const labHi = call?.labourer.nameLocal || call?.labourer.name || "";
  const colour = call?.cow.colour ?? "#1E88FF";
  const look = { name: cowName, colour, photoUrl: call?.cow.photoUrl ?? null };
  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const lastCow = [...bubbles].reverse().find((b) => b.who === "cow");
  const lastMe = [...bubbles].reverse().find((b) => b.who === "me");
  const answers = bubbles.filter((b) => b.who === "me" && b.parsed && b.parsed !== "unclear").map((b) => b.parsed!);
  const inCall = phase === "speaking" || phase === "listening" || phase === "thinking" || phase === "buttons";
  const myTurn = phase === "listening" || phase === "buttons";

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#07090C] text-text">
      {/* ── loading / error */}
      {phase === "loading" && (
        <div className="flex flex-1 items-center justify-center bg-black">
          <Logo size={40} />
        </div>
      )}
      {phase === "error" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-black px-8 text-center text-[15px] text-muted">
          {t.notFound}

        </div>
      )}

      {/* ── ringing: just her face, decline and answer */}
      {phase === "ringing" && (
        <div className="relative flex flex-1 flex-col items-center justify-center">
          <CowAvatar cow={look} size={180} ring={4} />
          <div className="absolute bottom-16 left-[28%] -translate-x-1/2">
            <button onClick={hangUp} aria-label="Decline" className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#EF4444] shadow-lg active:scale-95">
              <Phone size={30} strokeWidth={2} className="rotate-[135deg]" />
            </button>
          </div>
          <div className="absolute bottom-[52px] left-[72%] -translate-x-1/2">
            <button onClick={answer} aria-label="Answer" className="flex h-24 w-24 items-center justify-center rounded-full bg-[#22C55E] shadow-lg active:scale-95">
              <Phone size={40} strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {/* ── in call: one question at a time */}
      {inCall && (
        <div className="relative flex flex-1 flex-col">
          <div aria-hidden className="absolute inset-0 scale-110 bg-cover bg-center blur-md" style={{ backgroundImage: `url(${IMG.bgRinging})` }} />
          <div aria-hidden className="absolute inset-0 bg-[#07090C]/[0.82]" />

          {/* header 96px */}
          <div className="relative flex h-24 shrink-0 items-center gap-3 px-5 pt-6">
            <span className="relative">
              {phase === "speaking" && <span className="absolute inset-0 animate-ringout rounded-full" style={{ background: colour }} />}
              <CowAvatar cow={look} size={56} ring={3} />
            </span>
            <div>
              <div className="font-indic text-[20px] font-semibold leading-tight">{cowHi}</div>
              <div className="text-[15px] tabular-nums text-muted">{mmss}</div>
            </div>
            <button onClick={hangUp} aria-label="End call" className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EF4444] active:scale-95">
              <Phone size={22} strokeWidth={2} className="rotate-[135deg]" />
            </button>
          </div>

          {/* progress dots (scripted call only) */}
          {!agentMode && (
            <div className="relative mt-3 flex justify-center gap-2">
              {Array.from({ length: QUESTIONS }).map((_, i) => (
                <span key={i} className="h-2 w-2 rounded-full" style={{ background: answers[i] ? DOT[answers[i]] : "#FFFFFF33" }} />
              ))}
            </div>
          )}

          {/* the current question */}
          <div className="relative flex min-h-0 flex-1 items-center px-6">
            <div key={lastCow?.hi} className={`font-indic animate-fadeup text-[30px] font-semibold leading-[1.3] ${voiceName === null ? "text-[34px]" : ""}`}>
              {lastCow?.hi ?? "…"}
            </div>
          </div>

          {/* AI call: what he last said, the mic, and a box the Wispr Flow app types into */}
          {agentMode && (
            <div className="relative shrink-0 space-y-3 px-4 pb-3">
              {lastMe && <div className="font-indic truncate text-center text-[15px] italic text-muted">“{lastMe.hi}”</div>}
              <div className="flex items-center justify-center gap-2 text-[15px]">
                <span className={`flex h-9 w-9 items-center justify-center rounded-full ${phase === "listening" ? "bg-[#1E88FF] shadow-[0_0_24px_#1E88FF88]" : "bg-white/10"}`}>
                  <Mic size={18} strokeWidth={2} />
                </span>
                <span className="font-indic text-muted">{phase === "speaking" ? t.cowSpeaking(cowHi) : phase === "listening" ? t.speak : "…"}</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendToAgent(typed, "wispr");
                  setTyped("");
                }}
                className="flex items-center gap-2 rounded-2xl border border-white/20 bg-white/[0.08] p-1.5 pl-3"
              >
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onFocus={() => agentRef.current?.setMicMuted(true)}
                  onBlur={() => agentRef.current?.setMicMuted(false)}
                  placeholder={t.typeHint}
                  aria-label={t.typeHint}
                  className="font-indic min-w-0 flex-1 bg-transparent text-[16px] text-text outline-none placeholder:text-muted"
                />
                <button type="submit" aria-label="Send" disabled={!typed.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E88FF] disabled:opacity-40">
                  <SendHorizontal size={18} />
                </button>
              </form>
            </div>
          )}

          {/* mic / status */}
          {!agentMode && (
          <div className="relative flex h-32 shrink-0 flex-col items-center justify-center">
            {phase === "listening" && stt !== "buttons" ? (
              <>
                <div className="relative h-24 w-24">
                  {(speaking || stt === "browser") && (
                    <>
                      <span className="absolute inset-0 animate-ringout rounded-full bg-[#1E88FF]" />
                      <span className="absolute inset-0 animate-ringout-late rounded-full bg-[#1E88FF]" />
                    </>
                  )}
                  <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-[#1E88FF] shadow-[0_0_40px_#1E88FF88]">
                    <Mic size={40} strokeWidth={2} />
                  </span>
                </div>
                <div className="font-indic mt-2 text-center text-[17px]">
                  {interim ? <span className="italic text-muted">“{interim}”</span> : t.speak}
                </div>
              </>
            ) : phase === "speaking" ? (
              <div className="font-indic text-[17px] text-muted">{t.cowSpeaking(cowHi)}</div>
            ) : phase === "buttons" ? (
              <div className="font-indic text-[17px] text-muted">{t.pressBelow}</div>
            ) : (
              <div className="text-[17px] text-muted">…</div>
            )}
          </div>
          )}

          {/* answer buttons */}
          <div className={`relative shrink-0 space-y-3 px-4 pb-8 transition duration-200 ${myTurn || agentMode ? "scale-100 opacity-100" : "scale-[0.96] opacity-[0.45]"}`}>
            <div className="grid grid-cols-2 gap-3">
              <BigAnswer v="yes" pressed={pressed} enabled={myTurn || agentMode} onPress={pressButton} className="h-24 bg-[#16A34A]" icon={<Check size={28} strokeWidth={3} />} label={t.yes} />
              <BigAnswer v="no" pressed={pressed} enabled={myTurn || agentMode} onPress={pressButton} className="h-24 bg-[#DC2626]" icon={<X size={28} strokeWidth={3} />} label={t.no} />
            </div>
            <BigAnswer
              v="unknown"
              pressed={pressed}
              enabled={myTurn || agentMode}
              onPress={pressButton}
              className="h-16 w-full border-[1.5px] border-white/30 bg-white/[0.08]"
              icon={<HelpCircle size={24} strokeWidth={2} />}
              label={t.unknown}
              small
            />
          </div>
        </div>
      )}

      {/* ── ended / missed: the cow and her calf at dawn */}
      {(phase === "ended" || phase === "missed") && (
        <div className="relative flex flex-1 flex-col">
          <img src={IMG.bgEnded} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
          <div className="relative mt-24 px-6 text-center">
            <div className="font-indic text-[36px] font-bold text-ink">{phase === "missed" ? t.missed : t.thanks(labHi)}</div>
            <div className="mx-auto mt-6 flex max-w-[300px] items-center gap-4 rounded-2xl bg-white p-5 text-left text-ink shadow-2xl">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-white">
                <Stethoscope size={24} strokeWidth={2} />
              </span>
              <span className="font-indic text-[20px] font-semibold leading-snug">{phase === "missed" ? t.vetTold : t.vetComing}</span>
            </div>
          </div>
        </div>
      )}

      {debug && (
        <div className="relative z-10 bg-black/80 px-3 py-2 font-mono text-[10px] leading-relaxed text-emerald-200">
          {notes.map((n) => (
            <div key={n} className="text-amber-200">
              {n}
            </div>
          ))}
          stt={stt} · voice={voiceName === undefined ? "…" : voiceName ?? "none (text only)"}
          <br />
          turn latency (answer → next line):{" "}
          {latencies.length ? latencies.map((l, i) => <span key={i} className={l > 2000 ? "text-red-400" : ""}>{`${l}ms `}</span>) : "—"}
        </div>
      )}
    </div>
  );
}

function BigAnswer({
  v,
  pressed,
  enabled,
  onPress,
  className,
  icon,
  label,
  sub,
  small = false,
}: {
  v: Answer;
  pressed: Answer | null;
  enabled: boolean;
  onPress: (v: Answer) => void;
  className: string;
  icon: React.ReactNode;
  label: string;
  sub?: string;
  small?: boolean;
}) {
  const state = pressed === null ? "" : pressed === v ? "animate-flash" : "opacity-0";
  return (
    <button
      onClick={() => onPress(v)}
      disabled={!enabled}
      className={`font-indic flex items-center justify-center gap-2 rounded-3xl font-bold text-white transition duration-300 active:scale-95 ${
        enabled ? "shadow-[0_10px_30px_-10px_rgba(0,0,0,0.8)]" : ""
      } ${small ? "text-[24px]" : "text-[34px]"} ${state} ${className}`}
    >
      {icon}
      {label}
      {sub && <span className="font-sans text-[13px] font-medium opacity-80">{sub}</span>}
    </button>
  );
}
