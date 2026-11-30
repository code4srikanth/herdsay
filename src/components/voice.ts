"use client";
// Browser voice layer for the labourer phone.
//  • TTS: speechSynthesis (hi-IN). No Hindi voice installed → text-only mode.
//  • STT (no key): Web Speech API, lang hi-IN.
//  • STT (Wispr Flow key set on server): record mic → 16 kHz mono WAV → /api/stt.

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Heard = { text: string; confidence?: number; provider: "browser" | "wispr"; endedAt: number; aborted?: boolean; ms?: number };

// ───────────────────────── TTS ─────────────────────────

const voices = new Map<string, SpeechSynthesisVoice | null>();
const PREFERRED: Record<string, RegExp> = {
  hi: /swara|kalpana|hemant|madhur|google/i,
  te: /shruti|mohan|chitra|google/i,
};

/** Best installed voice for a language ("hi", "te", …), or null → the phone shows text only. */
export async function loadVoice(lang = "hi"): Promise<SpeechSynthesisVoice | null> {
  if (voices.has(lang)) return voices.get(lang)!;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const pick = () => {
    const vs = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
    return vs.find((v) => /natural|online/i.test(v.name)) ?? vs.find((v) => PREFERRED[lang]?.test(v.name)) ?? vs[0] ?? null;
  };
  let v = pick();
  if (!v && window.speechSynthesis.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 1200);
      window.speechSynthesis.addEventListener(
        "voiceschanged",
        () => {
          clearTimeout(t);
          resolve();
        },
        { once: true },
      );
    });
    v = pick();
  }
  voices.set(lang, v);
  return v;
}

export const loadHindiVoice = () => loadVoice("hi");

/** Call inside a user gesture (tap) so mobile browsers allow speech later. */
export function unlockSpeech() {
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

/**
 * Speak one line. Resolves when finished. `onStart` fires the moment audio starts
 * (used to measure turn latency).
 */
export async function speak(text: string, onStart?: () => void, lang = "hi"): Promise<{ voiced: boolean }> {
  const voice = await loadVoice(lang);
  if (!voice) {
    onStart?.();
    // Text-only: give time to read it on screen.
    await new Promise((r) => setTimeout(r, Math.min(6000, 900 + text.length * 45)));
    return { voiced: false };
  }
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang || `${lang}-IN`;
    u.rate = 0.95;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      resolve({ voiced: true });
    };
    // Some Chrome builds never fire onend; don't hang the call.
    const watchdog = setTimeout(finish, 4000 + text.length * 110);
    u.onstart = () => onStart?.();
    u.onend = finish;
    u.onerror = finish;
    synth.speak(u);
  });
}

export function stopSpeaking() {
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

// ───────────────────────── STT: browser ─────────────────────────

export function browserSttAvailable(): boolean {
  return typeof window !== "undefined" && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

let activeAbort: (() => void) | null = null;

export function abortListening() {
  activeAbort?.();
}

export function listenBrowser(onInterim: (t: string) => void, maxMs = 8000, lang = "hi-IN"): Promise<Heard> {
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  return new Promise((resolve) => {
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = "";
    let conf: number | undefined;
    let settled = false;
    const settle = (h: Partial<Heard>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeAbort = null;
      resolve({ text: finalText, confidence: conf, provider: "browser", endedAt: performance.now(), ...h });
    };
    const timer = setTimeout(() => {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }, maxMs);
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          finalText += r[0].transcript;
          conf = r[0].confidence;
        } else interim += r[0].transcript;
      }
      onInterim((finalText + " " + interim).trim());
      if (finalText) settle({}); // answer captured — move on immediately
    };
    rec.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") settle({ text: "", aborted: true });
      else settle({});
    };
    rec.onend = () => settle({});
    activeAbort = () => {
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      settle({ text: "", aborted: true });
    };
    try {
      rec.start();
    } catch {
      settle({});
    }
  });
}

// ───────────────────────── STT: Wispr Flow (record → WAV → server) ─────────────────────────

let micStream: MediaStream | null = null;

export async function ensureMic(): Promise<boolean> {
  if (micStream) return true;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    return true;
  } catch {
    return false;
  }
}

function encodeWav16k(chunks: Float32Array[], inRate: number): string {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const input = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    input.set(c, o);
    o += c.length;
  }
  const ratio = inRate / 16000;
  const outLen = Math.floor(input.length / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    // simple averaging downsampler
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const s = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (off: number, s: string) => [...s].forEach((ch, i) => v.setUint8(off + i, ch.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Record one answer with a simple voice-activity detector, then transcribe via Wispr Flow. */
export async function listenWispr(onLevel: (speaking: boolean) => void, maxMs = 7000, lang = "hi"): Promise<Heard> {
  if (!(await ensureMic()) || !micStream) throw new Error("microphone not available");
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(micStream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let noise = 0.01;
  let frames = 0;
  let speechStarted = false;
  let lastVoice = 0;
  const t0 = performance.now();

  const recorded = await new Promise<{ aborted: boolean; endedAt: number }>((resolve) => {
    let settled = false;
    const settle = (aborted: boolean) => {
      if (settled) return;
      settled = true;
      activeAbort = null;
      resolve({ aborted, endedAt: performance.now() });
    };
    activeAbort = () => settle(true);
    proc.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
      const rms = Math.sqrt(sum / d.length);
      frames++;
      if (frames <= 3) noise = Math.max(noise, rms); // calibrate on the first ~250 ms
      const voiced = rms > Math.max(0.015, noise * 2.5);
      const now = performance.now();
      if (voiced) {
        speechStarted = true;
        lastVoice = now;
      }
      onLevel(voiced);
      chunks.push(new Float32Array(d));
      if (speechStarted && now - lastVoice > 750) settle(false); // 0.75 s of silence after speech
      if (!speechStarted && now - t0 > 6000) settle(false);
      if (now - t0 > maxMs) settle(false);
    };
    src.connect(proc);
    proc.connect(ctx.destination);
  });

  proc.disconnect();
  src.disconnect();
  void ctx.close();
  onLevel(false);
  if (recorded.aborted) return { text: "", provider: "wispr", endedAt: recorded.endedAt, aborted: true };
  if (!speechStarted) return { text: "", provider: "wispr", endedAt: recorded.endedAt };

  const audio = encodeWav16k(chunks, ctx.sampleRate);
  const res = await fetch("/api/stt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audio, language: lang }),
  });
  if (!res.ok) throw new Error(`stt ${res.status}`);
  const j = (await res.json()) as { text: string; ms?: number };
  return { text: j.text, provider: "wispr", endedAt: recorded.endedAt, ms: j.ms };
}
