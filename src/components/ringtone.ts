"use client";
// Two-tone ringtone with WebAudio (no audio files). Needs one user tap first
// (unlockAudio) on mobile; if blocked it stays silent and the screen still rings.

let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

export function unlockAudio() {
  try {
    ctx = ctx ?? new AudioContext();
    void ctx.resume();
  } catch {
    /* ignore */
  }
}

function burst() {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  for (const [i, f] of [440, 480].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.05);
    g.gain.setValueAtTime(0.08, t + 1.0);
    g.gain.linearRampToValueAtTime(0, t + 1.1);
    o.connect(g).connect(ctx.destination);
    o.start(t + i * 0.001);
    o.stop(t + 1.2);
  }
}

export function startRinging() {
  stopRinging();
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
  }
  burst();
  timer = setInterval(burst, 3000);
  try {
    navigator.vibrate?.([800, 400, 800, 400, 800]);
  } catch {
    /* ignore */
  }
}

export function stopRinging() {
  if (timer) clearInterval(timer);
  timer = null;
  try {
    navigator.vibrate?.(0);
  } catch {
    /* ignore */
  }
}
