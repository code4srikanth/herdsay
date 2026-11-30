"use client";
// One cow, live. In order of importance:
//  1. what is happening to her, in one sentence (and the call, when there is one)
//  2. the collar feed — you are her collar
//  3. now vs her own normal for this hour
//  4. what changes Herdsay's decision: calving date, who looks after her
//  5. collar health · 6. timeline
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Phone as PhoneIcon, Battery, Check, CircleDot, HelpCircle, PhoneCall, PhoneMissed, Radio, ShieldCheck, Signal, Undo2, Unplug, Waves, X, Zap } from "lucide-react";
import { CowAvatar } from "./brand";
import { unlockAudio } from "./ringtone";
import { loadHindiVoice, unlockSpeech } from "./voice";
import { useLive } from "./useLive";
import type { DashboardState } from "@/lib/state";
import type { CowDetail as Detail } from "@/app/api/cows/[id]/route";

type State = DashboardState;
type Alert = State["alerts"][number];
type Call = Alert["calls"][number];

export const PILL: Record<string, { label: string; cls: string }> = {
  URGENT: { label: "Urgent", cls: "bg-urgent text-white" },
  WATCH: { label: "Watch", cls: "bg-watch text-ink" },
  CHECK_COLLAR: { label: "Check collar", cls: "bg-checkcollar text-ink" },
  NORMAL: { label: "Calm", cls: "bg-calm/15 text-calm" },
};

const TYPE_LABEL: Record<string, string> = {
  CALVING_TROUBLE: "Calving trouble",
  COLLAR_ISSUE: "Collar problem",
  ABNORMAL_BEHAVIOUR: "Unusual behaviour",
  SINGLE_READING: "One odd reading",
  VET_CHECK: "Check asked by the vet",
};

const isLive = (c?: Call) => c?.status === "RINGING" || c?.status === "IN_PROGRESS";

type Verdict = { tone: "call" | "held" | "calm"; explain: string; sent: number; endpoint: string; at: number; pattern: string };

const PATTERNS = [
  { id: "restless", label: "Restless, stopped chewing", sub: "3 readings", icon: Zap },
  { id: "collar_off", label: "Collar slipped off", sub: "3 flat readings", icon: Unplug },
  { id: "odd", label: "One odd reading", sub: "1 rumination dip", icon: Waves },
  { id: "normal", label: "Back to normal", sub: "1 normal reading", icon: Undo2 },
] as const;

export function CowDetail({
  cowId,
  state,
  serverNow,
  onSelect,
}: {
  cowId: string;
  state: State;
  serverNow: () => number;
  onSelect: (id: string) => void;
}) {
  const { data: d, refresh } = useLive<Detail>(`/api/cows/${encodeURIComponent(cowId)}`);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => setVerdict(null), [cowId]);

  const cowState = state.cows.find((c) => c.id === cowId);
  const alerts = useMemo(() => state.alerts.filter((a) => a.cowId === cowId), [state, cowId]);
  const pinned = useMemo(() => {
    const live = alerts.find((a) => a.calls.some(isLive));
    if (live) return { alert: live, call: live.calls.find(isLive)! };
    const recent = alerts.find((a) => a.calls[0]);
    if (recent && (!recent.resolvedAt || serverNow() - Date.parse(recent.calls[0].createdAt) < 30 * 60000)) return { alert: recent, call: recent.calls[0] };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts]);
  const openHeld = alerts.find((a) => !a.resolvedAt && a.calls.length === 0);

  if (!d || !cowState || d.cow.id !== cowId) {
    return <div className="p-10 text-[15px] text-muted">Reading her collar…</div>;
  }
  const cow = d.cow;
  const look = { name: cow.name, colour: cow.colour, photoUrl: cow.photoUrl };
  const lab = cow.labourer;

  async function send(pattern: string) {
    unlockAudio();
    unlockSpeech();
    void loadHindiVoice();
    setBusy(pattern);
    try {
      const res = await fetch(`/api/cows/${encodeURIComponent(cowId)}/collar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pattern }),
      });
      const j = await res.json();
      setVerdict({ tone: j.tone ?? "held", explain: j.explain ?? j.error ?? "Something went wrong.", sent: j.sent ?? 0, endpoint: j.endpoint ?? "", at: Date.now(), pattern });
      void refresh();
    } finally {
      setBusy(null);
    }
  }

  // the vet overrules Herdsay: ring the labourer now
  async function callNow() {
    unlockAudio();
    unlockSpeech();
    void loadHindiVoice();
    await fetch(`/api/cows/${encodeURIComponent(cowId)}/call`, { method: "POST" });
    void refresh();
  }

  // a cow on this farm that isn't due to calve — the contrast that wins
  const contrast = verdict?.tone === "call" ? state.cows.find((c) => c.id !== cowId && (c.calvingDueDays === null || c.calvingDueDays > 7) && c.status === "NORMAL") : null;

  return (
    <div className="mx-auto max-w-[860px] space-y-6 px-8 py-6">
      {/* ── 1. who she is, and what is happening */}
      <section className="flex items-start gap-5">
        <CowAvatar cow={look} size={80} ring={3} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[32px] font-semibold leading-tight tracking-tight">{cow.name}</h1>
            {cow.nameLocal && <span className="font-indic text-[22px] text-muted">{cow.nameLocal}</span>}
            <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${PILL[cow.status].cls}`}>{PILL[cow.status].label}</span>
          </div>
          <div className="mt-1 text-[14px] text-muted">
            {cow.breed} · {cow.ageYears} yrs · {cow.parity} calving{cow.parity === 1 ? "" : "s"} · Collar {cow.collarId}
          </div>
          <p className="mt-3 text-[19px] leading-snug">{sentence(d, pinned, openHeld)}</p>
        </div>
        <CallButton d={d} live={!!pinned && isLive(pinned.call)} vetName={state.vet.name} />
      </section>

      {/* ── 2. collar feed: you are the collar */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline gap-3">
          <h2 className="text-[16px] font-semibold">Collar feed</h2>
          <span className="text-[13px] text-faint">simulated hardware · no real collar on your desk, so you send what hers would</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {PATTERNS.map((p) => (
            <button
              key={p.id}
              onClick={() => void send(p.id)}
              disabled={!!busy}
              className="group flex flex-col items-start gap-1 rounded-xl border border-line bg-surface2 p-3 text-left transition hover:border-white/30 hover:bg-[#222a26] active:scale-[0.98] disabled:opacity-60"
            >
              <p.icon size={18} strokeWidth={1.75} style={{ color: cow.colour }} />
              <span className="text-[14px] font-medium leading-tight">{busy === p.id ? "Sending…" : p.label}</span>
              <span className="text-[12px] text-faint">{p.sub}</span>
            </button>
          ))}
        </div>
        {verdict && (
          <div key={verdict.at} className="mt-4 animate-fadeup space-y-2">
            <div className="font-mono text-[12px] text-faint">
              {verdict.sent} reading{verdict.sent === 1 ? "" : "s"} → {verdict.endpoint}
            </div>
            <div
              className={`flex items-start gap-2 rounded-xl px-4 py-3 text-[15px] ${
                verdict.tone === "call" ? "bg-urgent/15 text-text" : verdict.tone === "calm" ? "bg-calm/10 text-text" : "bg-surface2 text-text"
              }`}
            >
              {verdict.tone === "call" ? (
                <PhoneCall size={18} className="mt-0.5 shrink-0 text-urgent" />
              ) : verdict.tone === "calm" ? (
                <Check size={18} className="mt-0.5 shrink-0 text-calm" />
              ) : (
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-calm" />
              )}
              <span>
                <span className="font-semibold">Herdsay: </span>
                {verdict.explain}
              </span>
            </div>
            {verdict.tone !== "call" && !(pinned && isLive(pinned.call)) && (
              <button
                onClick={() => void callNow()}
                className="inline-flex items-center gap-2 rounded-full bg-[#22C55E] px-4 py-2 text-[14px] font-semibold text-white shadow-[0_0_24px_#22C55E55] transition hover:scale-[1.02] active:scale-95"
              >
                <PhoneIcon size={16} /> Call {lab.name} anyway
              </button>
            )}
            {contrast && (
              <button onClick={() => onSelect(contrast.id)} className="inline-flex items-center gap-2 text-[14px] text-muted hover:text-text">
                Now try the same on {contrast.name}, who isn&rsquo;t due to calve <ArrowRight size={14} />
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── the call, pinned while it matters */}
      {pinned && <CallCard alert={pinned.alert} call={pinned.call} serverNow={serverNow} vetLang={state.vet.languageName} />}
      {!pinned && openHeld && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <div className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
            <ShieldCheck size={18} className="text-calm" /> Held back · {TYPE_LABEL[openHeld.type] ?? openHeld.type}
          </div>
          <Reasons reasons={openHeld.reasons} />
          <div className="mt-4 text-[14px] text-muted">Herdsay didn&rsquo;t wake {lab.name}. If you want him to look at her, call him from the top of this page.</div>
        </section>
      )}

      {/* ── 3. now vs her normal */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline gap-3">
          <h2 className="text-[16px] font-semibold">Now vs her normal</h2>
          <span className="text-[13px] text-faint">last 24 h · band = her own 7-day normal for each hour</span>
          <LastSeen t={d.latest?.t ?? null} serverNow={serverNow} />
        </div>
        <ActivityChart d={d} />
        <div className="mt-4 divide-y divide-line">
          <SignalRow d={d} k="activity" label="Activity" unit="" />
          <SignalRow d={d} k="ruminationMin" label="Rumination" unit="min/h" />
          <SignalRow d={d} k="lyingMin" label="Lying down" unit="min/h" />
        </div>
      </section>

      {/* ── 4. context that changes the decision */}
      <Context d={d} state={state} />

      {/* ── 5. collar health */}
      <section className="grid grid-cols-3 gap-3">
        <Health icon={<Battery size={18} />} label="Battery" value={d.latest ? `${d.latest.battery}%` : "—"} warn={!!d.latest && d.latest.battery < 15} />
        <Health icon={<Signal size={18} />} label="Signal" value={d.latest ? `${d.latest.signal}%` : "—"} warn={!!d.latest && d.latest.signal < 20} />
        <Health icon={<Radio size={18} />} label="Collar" value={d.latest?.flat ? "Not on her" : "On, sending"} warn={!!d.latest?.flat} />
      </section>

      {/* ── 6. timeline */}
      <Timeline d={d} lab={lab.name} />
    </div>
  );
}

/* ───────────────────────── the vet's call button */
function CallButton({ d, live, vetName }: { d: Detail; live: boolean; vetName: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lab = d.cow.labourer;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setErr(null);
    setOpen(false);
  }, [d.cow.id]);

  if (!lab.voice) {
    // No voice script in his language yet: be honest, and hand the vet the number.
    return (
      <div className="relative flex shrink-0 flex-col items-center gap-1.5 text-center">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={`Phone ${lab.name}`}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-surface2 text-text ring-1 ring-line transition hover:ring-white/40"
        >
          <PhoneIcon size={26} />
        </button>
        <span className="text-[13px] font-medium">Phone {lab.name}</span>
        <span className="max-w-[150px] text-[11px] leading-tight text-faint">
          no <span className="font-indic">{lab.languageName?.native}</span> voice yet
        </span>
        {open && (
          <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-72 animate-fadeup rounded-xl border border-line bg-surface p-4 text-left shadow-2xl">
            <div className="text-[14px] leading-snug">
              {lab.name} speaks <span className="font-indic">{lab.languageName?.native}</span> ({lab.languageName?.en}). Herdsay can&rsquo;t speak it yet, so it won&rsquo;t call him in a language he may not follow.
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="text-[18px] font-semibold tabular-nums">{lab.phone}</span>
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(lab.phone);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="ml-auto rounded-lg bg-surface2 px-3 py-1.5 text-[12px] text-text hover:bg-[#222a26]"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="mt-2 text-[12px] text-faint">Tip: give her a Hindi-speaking labourer under &ldquo;Looked after by&rdquo; and Herdsay can call.</div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
      <button
        onClick={async () => {
          unlockAudio();
          unlockSpeech();
          void loadHindiVoice();
          setBusy(true);
          setErr(null);
          const res = await fetch(`/api/cows/${encodeURIComponent(d.cow.id)}/call`, { method: "POST" });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) setErr(j.error ?? "Could not call");
          setBusy(false);
        }}
        disabled={busy || live}
        aria-label={`Call ${lab.name}`}
        className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-[0_0_30px_#22C55E66] transition hover:scale-105 active:scale-95 disabled:scale-100 disabled:opacity-50"
      >
        {live && <span className="absolute inset-0 animate-ringout rounded-full bg-[#22C55E]" />}
        <PhoneIcon size={26} strokeWidth={2} className="relative" />
      </button>
      <span className="text-[13px] font-medium">{live ? "On a call" : busy ? "Calling…" : `Call ${lab.name}`}</span>
      <span className="max-w-[150px] text-[11px] leading-tight text-faint">
        Herdsay rings him as {d.cow.name}, in <span className="font-indic">{lab.languageName?.native}</span> · answers go to {vetName.split(" ").slice(0, 2).join(" ")}
      </span>
      {err && <span className="max-w-[160px] text-[11px] text-urgent">{err}</span>}
    </div>
  );
}

/* ───────────────────────── sentence */
function sentence(d: Detail, pinned: { alert: Alert; call: Call } | null, held?: Alert) {
  const lab = d.cow.labourer.name;
  if (pinned) {
    const s = pinned.call.status;
    if (s === "RINGING") return `${d.cow.name} is calling ${lab} right now.`;
    if (s === "IN_PROGRESS") return `${d.cow.name} is talking to ${lab}.`;
    if (s === "MISSED") return `${lab} didn't answer. The vet has been told to phone him.`;
    return `${lab} answered. The vet has the summary.`;
  }
  if (d.latest?.flat) return "Her collar isn't reading. Not a cow problem, so nobody was woken up.";
  if (held) return `Something is unusual, but not enough to ring ${lab}. The vet decides.`;
  if (!d.z || !d.normal) return "Collar connected.";
  const off = (["activity", "ruminationMin", "lyingMin"] as const).filter((k) => Math.abs(d.z![k]) > 2);
  const hour = new Date(d.latest!.t).toLocaleTimeString("en-IN", { hour: "numeric", hour12: true, timeZone: "Asia/Kolkata" }).replace(/\s/g, " ");
  if (!off.length) return `Calm, just like her usual ${hour}.`;
  return `A little off for ${hour}: ${off.map((k) => LABEL[k].toLowerCase()).join(" and ")}. Herdsay is watching.`;
}

const LABEL = { activity: "Activity", ruminationMin: "Rumination", lyingMin: "Lying down" } as const;

/* ───────────────────────── chart */
function ActivityChart({ d }: { d: Detail }) {
  const W = 760;
  const H = 150;
  const pts = d.series.filter((p) => !p.flat);
  if (pts.length < 2 || !d.band.length) return <div className="mt-4 h-[150px] text-[13px] text-faint">Building her normal…</div>;
  const t0 = Date.parse(d.series[0].t);
  const t1 = Date.parse(d.now);
  const max = Math.max(...pts.map((p) => p.activity), ...d.band.map((b) => b.activity.mean + 2 * b.activity.std)) * 1.08;
  const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const y = (v: number) => H - (v / max) * H;
  const band = d.band.filter((b) => Date.parse(b.t) >= t0 - 3600e3);
  // a step band per hour
  const upper = band.flatMap((b) => {
    const s = Math.max(t0, Date.parse(b.t)), e = Math.min(t1, Date.parse(b.t) + 3600e3);
    const v = y(b.activity.mean + 2 * b.activity.std);
    return e > s ? [`${x(s)},${v}`, `${x(e)},${v}`] : [];
  });
  const lower = band
    .flatMap((b) => {
      const s = Math.max(t0, Date.parse(b.t)), e = Math.min(t1, Date.parse(b.t) + 3600e3);
      const v = y(Math.max(0, b.activity.mean - 2 * b.activity.std));
      return e > s ? [`${x(s)},${v}`, `${x(e)},${v}`] : [];
    })
    .reverse();
  const line = pts.map((p) => `${x(Date.parse(p.t))},${y(p.activity)}`).join(" ");
  const last = pts[pts.length - 1];
  const lastOff = d.z ? Math.abs(d.z.activity) > 2 : false;
  const ticks = [0, 6, 12, 18].map((h) => t1 - h * 3600e3);
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} className="mt-4 w-full" preserveAspectRatio="none">
      <polygon points={[...upper, ...lower].join(" ")} fill={d.cow.colour} opacity={0.14} />
      <polyline points={line} fill="none" stroke="#F4EFE6" strokeWidth={1.75} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(Date.parse(last.t))} cy={y(last.activity)} r={4.5} fill={lastOff ? "#FF4D4F" : d.cow.colour} />
      {ticks.map((t, i) => (
        <text key={i} x={x(t)} y={H + 14} textAnchor={i === 0 ? "end" : "middle"} className="fill-[#77736A] text-[11px]">
          {i === 0 ? "now" : `${[0, 6, 12, 18][i]} h ago`}
        </text>
      ))}
    </svg>
  );
}

function SignalRow({ d, k, label, unit }: { d: Detail; k: "activity" | "ruminationMin" | "lyingMin"; label: string; unit: string }) {
  const v = d.latest?.[k];
  const n = d.normal?.[k];
  const z = d.z?.[k] ?? 0;
  const off = Math.abs(z) > 2;
  let words = "—";
  if (v !== undefined && n && !d.latest?.flat) {
    const r = n.mean > 0 ? v / n.mean : 1;
    words = Math.abs(r - 1) < 0.1 ? "normal for this hour" : r > 1 ? (r >= 1.5 ? `${r.toFixed(1)}× her normal` : `${Math.round((r - 1) * 100)}% above her normal`) : `${Math.round((1 - r) * 100)}% below her normal`;
  }
  const spark = d.series.slice(-60).map((p) => (p.flat ? 0 : p[k]));
  const smax = Math.max(1, ...spark);
  return (
    <div className="flex h-12 items-center gap-4">
      <span className="w-28 text-[14px] text-muted">{label}</span>
      <span className="w-24 text-[17px] font-semibold tabular-nums">
        {d.latest?.flat ? "—" : v ?? "—"} <span className="text-[12px] font-normal text-faint">{unit}</span>
      </span>
      <span className="w-28 text-[13px] tabular-nums text-faint">normal {n ? Math.round(n.mean) : "—"}</span>
      <span className={`flex-1 text-[14px] ${off ? (z > 0 ? "text-watch" : "text-urgent") : "text-muted"}`}>{words}</span>
      <svg viewBox={`0 0 ${spark.length} 20`} className="h-5 w-24" preserveAspectRatio="none">
        <polyline points={spark.map((s, i) => `${i},${20 - (s / smax) * 18}`).join(" ")} fill="none" stroke={off ? "#F5B13D" : "#77736A"} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function LastSeen({ t, serverNow }: { t: string | null; serverNow: () => number }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  if (!t) return null;
  const s = Math.max(0, Math.round((serverNow() - Date.parse(t)) / 1000));
  return (
    <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] tabular-nums text-faint">
      <span className={`h-1.5 w-1.5 rounded-full ${s < 90 ? "animate-breathe bg-calm" : "bg-watch"}`} />
      last reading {s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`} ago
    </span>
  );
}

/* ───────────────────────── context */
function Context({ d, state }: { d: Detail; state: State }) {
  const cow = d.cow;
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState<string>(cow.calvingDueDays === null ? "" : String(cow.calvingDueDays));
  useEffect(() => setDays(cow.calvingDueDays === null ? "" : String(cow.calvingDueDays)), [cow.id, cow.calvingDueDays]);

  async function patch(body: object) {
    await fetch(`/api/cows/${encodeURIComponent(cow.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  const due = cow.calvingDueDays;
  const lang = cow.labourer.languageName;

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[16px] font-semibold">What Herdsay knows about her</h2>
      <div className="mt-3 divide-y divide-line">
        <div className="flex min-h-12 items-center gap-4 py-2">
          <span className="w-40 text-[14px] text-muted">Calving due</span>
          {editing ? (
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <span className="text-[14px]">in</span>
              <input
                autoFocus
                type="number"
                min={-2}
                max={300}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="h-9 w-20 rounded-lg border border-line bg-surface2 px-2 text-[14px] outline-none focus:border-white/40"
              />
              <span className="text-[14px]">days</span>
              <button
                onClick={async () => {
                  await patch({ calvingDueDays: days === "" ? null : Number(days) });
                  setEditing(false);
                }}
                className="h-9 rounded-lg bg-text px-3 text-[13px] font-semibold text-ink"
              >
                Save
              </button>
              <button
                onClick={async () => {
                  await patch({ calvingDueDays: null });
                  setEditing(false);
                }}
                className="h-9 rounded-lg px-3 text-[13px] text-muted hover:text-text"
              >
                Not pregnant
              </button>
            </div>
          ) : (
            <>
              <span className="flex-1 text-[15px]">
                {due === null ? "Not pregnant" : due >= 0 ? `In ${due} day${due === 1 ? "" : "s"}` : `${-due} day${due === -1 ? "" : "s"} overdue`}
                {due !== null && <span className="ml-2 text-[12px] text-faint">vet-confirmed</span>}
              </span>
              <button onClick={() => setEditing(true)} className="text-[13px] text-muted hover:text-text">
                Change
              </button>
            </>
          )}
        </div>
        <div className="flex min-h-12 items-center gap-4 py-2">
          <span className="w-40 text-[14px] text-muted">Looked after by</span>
          <select
            value={cow.labourer.id}
            onChange={(e) => void patch({ labourerId: e.target.value })}
            className="h-9 flex-1 rounded-lg border border-line bg-surface2 px-2 text-[14px] outline-none focus:border-white/40"
          >
            {state.labourers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.languageName?.native} ({l.languageName?.en}) · from {l.homeState}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-h-12 items-start gap-4 py-3">
          <span className="w-40 text-[14px] text-muted">If she&rsquo;s in trouble</span>
          <span className="flex-1 text-[15px] leading-snug">
            {due === null || due > 7 || due < -2 ? (
              <>Herdsay flags it to {state.vet.name} and does not wake {cow.labourer.name}: she isn&rsquo;t close to calving.</>
            ) : cow.labourer.voice ? (
              <>
                Herdsay phones {cow.labourer.name} as {cow.name}. She asks in <span className="font-indic">हिन्दी</span>; he answers in{" "}
                <span className="font-indic">{lang?.native}</span> or any language; {state.vet.name} gets the answers in{" "}
                <span className="font-indic">{state.vet.languageName?.native}</span>.
              </>
            ) : (
              <>
                Herdsay has no {lang?.en} voice script yet, so it tells {state.vet.name} to phone {cow.labourer.name} directly.
              </>
            )}
          </span>
        </div>
      </div>
    </section>
  );
}

function Health({ icon, label, value, warn }: { icon: React.ReactNode; label: string; value: string; warn: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
      <span className={warn ? "text-watch" : "text-muted"}>{icon}</span>
      <div>
        <div className="text-[12px] text-faint">{label}</div>
        <div className={`text-[15px] font-semibold ${warn ? "text-watch" : ""}`}>{value}</div>
      </div>
    </div>
  );
}

/* ───────────────────────── timeline */
function Timeline({ d, lab }: { d: Detail; lab: string }) {
  const items = [
    ...d.alerts.map((a) => ({
      t: a.createdAt,
      key: a.id,
      icon: a.calls[0] ? a.calls[0].status === "MISSED" ? <PhoneMissed size={16} className="text-urgent" /> : <PhoneCall size={16} className="text-text" /> : <ShieldCheck size={16} className="text-calm" />,
      title: TYPE_LABEL[a.type] ?? a.type,
      sub: a.calls[0]
        ? `${a.calls[0].initiatedBy === "vet" ? "Vet asked Herdsay to call" : "Herdsay called"} ${lab} · ${
            a.calls[0].status === "MISSED" ? "no answer" : a.calls[0].status === "COMPLETED" ? "vet has the summary" : "calling…"
          }`
        : a.type === "COLLAR_ISSUE"
          ? "Held back · collar problem, nobody called"
          : a.type === "SINGLE_READING"
            ? "Held back · not a pattern"
            : "Held back · vet decides",
    })),
    ...d.history.map((h) => ({ t: h.date, key: h.id, icon: <CircleDot size={16} className="text-faint" />, title: h.details, sub: h.type === "EXPECTED_CALVING" ? "vet-confirmed · upcoming" : "vet record" })),
  ].sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[16px] font-semibold">Timeline</h2>
      <div className="mt-3 divide-y divide-line">
        {items.map((i) => (
          <div key={i.key} className="flex items-center gap-3 py-2.5">
            {i.icon}
            <span className="text-[14px]">{i.title}</span>
            <span className="text-[13px] text-faint">· {i.sub}</span>
            <span className="ml-auto text-[12px] tabular-nums text-faint">{when(i.t)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function when(t: string) {
  const ms = Date.now() - Date.parse(t);
  const day = 86400e3;
  if (ms < 0) return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (ms < 3600e3) return `${Math.max(1, Math.round(ms / 60000))} min ago`;
  if (ms < day) return `${Math.round(ms / 3600e3)} h ago`;
  return `${Math.round(ms / day)} d ago`;
}

/* ───────────────────────── call card (live transcript → summary) */
function Reasons({ reasons }: { reasons: string[] }) {
  return (
    <ul className="space-y-1.5">
      {reasons.map((r) => (
        <li key={r} className="flex gap-3 text-[14px] text-text">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
          {r}
        </li>
      ))}
    </ul>
  );
}

function CallCard({ alert, call, serverNow, vetLang }: { alert: Alert; call: Call; serverNow: () => number; vetLang?: { native: string; en: string } }) {
  const [lang, setLang] = useState<"vet" | "en">("vet");
  const c = alert.cowColour;
  const done = !!call.summaryVetLang;
  const live = isLive(call);
  const scroller = useRef<HTMLDivElement>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!live) return;
    const i = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [live]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [call.turns.length]);
  const clock = call.endedAt ? Date.parse(call.endedAt) - Date.parse(alert.createdAt) : null;
  const elapsed = serverNow() - Date.parse(call.createdAt);

  return (
    <section className="overflow-hidden rounded-2xl border bg-surface" style={{ borderColor: `${c}66` }}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-3">
        {live && <span className="h-2 w-2 animate-glow rounded-full" style={{ background: c }} />}
        <span className="text-[15px] font-semibold">
          {call.initiatedBy === "vet" && live ? "You asked · " : ""}{call.status === "RINGING" ? `Ringing ${alert.labourerName}` : live ? `On the call with ${alert.labourerName}` : call.status === "MISSED" ? `${alert.labourerName} didn’t answer` : `Call with ${alert.labourerName}`}
        </span>
        <span className="font-indic text-[13px] text-muted">
          {vetLang?.native}
        </span>
        <span className="ml-auto text-right">
          {live ? (
            <span className="text-[14px] tabular-nums text-muted">{mmss(elapsed)}</span>
          ) : clock !== null && call.status === "COMPLETED" ? (
            <span className="text-[13px] text-muted">
              Collar → vet{" "}
              <span className="text-[18px] font-semibold tabular-nums" style={{ color: c }}>
                {humanDuration(clock)}
              </span>
            </span>
          ) : null}
        </span>
      </div>
      <div className={`grid gap-6 p-5 ${done ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
        {done && (
          <div>
            <div className="rounded-xl bg-surface2 p-4" style={{ borderLeft: `4px solid ${c}` }}>
              {(lang === "vet" ? call.summaryVetLang! : call.summaryEn ?? "").split("\n").map((line, i) => (
                <p key={`${lang}-${i}`} className={`${lang === "vet" ? "font-indic text-[18px]" : "text-[15px]"} animate-fadeup leading-[1.6]`} style={{ animationDelay: `${i * 100}ms` }}>
                  {line || " "}
                </p>
              ))}
            </div>
            <div className="mt-2 inline-flex rounded-full bg-surface2 p-1 text-[12px]">
              {(["vet", "en"] as const).map((l) => (
                <button key={l} onClick={() => setLang(l)} className={`rounded-full px-3 py-1 ${lang === l ? "bg-text text-ink" : "text-muted"}`}>
                  {l === "vet" ? <span className="font-indic">{vetLang?.native ?? "Vet"}</span> : "English"}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={done ? "opacity-75" : ""}>
          <div className="label mb-2">{live ? "Live transcript" : "Transcript"}</div>
          <div ref={scroller} className="max-h-[280px] space-y-3 overflow-y-auto pr-2">
            {call.turns.length === 0 && <div className="text-[14px] text-muted">{call.status === "RINGING" ? `Ringing ${alert.labourerName}’s phone → answer it on the right` : "—"}</div>}
            {call.turns.map((t, i) =>
              t.speaker === "COW" ? (
                <div key={i} className="max-w-[92%] animate-fadeup">
                  <div className="font-indic text-[16px] leading-snug">{t.text}</div>
                  {t.textEn && <div className="text-[13px] text-muted">{t.textEn}</div>}
                </div>
              ) : (
                <div key={i} className="flex animate-fadeup justify-end">
                  <span className="flex flex-col items-end gap-1">
                    <AnswerPill parsed={t.parsed} text={t.text} lang={call.language} />
                    <span className="text-[11px] text-faint">
                      {t.sttProvider === "button" ? "tapped a button" : `“${t.text}” · ${t.sttProvider === "wispr" ? "typed by Wispr Flow" : t.sttProvider === "elevenlabs" ? "heard by the ElevenLabs agent" : "heard by browser speech"}`}
                    </span>
                  </span>
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const ANSWER_WORDS: Record<string, Record<string, string>> = {
  hi: { yes: "हाँ", no: "नहीं", unknown: "पता नहीं" },
  te: { yes: "అవును", no: "కాదు", unknown: "తెలియదు" },
  en: { yes: "Yes", no: "No", unknown: "Don't know" },
};

function AnswerPill({ parsed, text, lang = "te" }: { parsed: string | null; text: string; lang?: string }) {
  const w = ANSWER_WORDS[lang] ?? ANSWER_WORDS.en;
  const map: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
    yes: { cls: "bg-[#16A34A] text-white", icon: <Check size={16} strokeWidth={2.5} />, label: w.yes },
    no: { cls: "bg-[#DC2626] text-white", icon: <X size={16} strokeWidth={2.5} />, label: w.no },
    unknown: { cls: "bg-surface2 text-text border border-white/30", icon: <HelpCircle size={16} strokeWidth={1.75} />, label: w.unknown },
  };
  const m = parsed ? map[parsed] : undefined;
  if (!m) return <span className="font-indic rounded-full border border-watch/60 px-3 py-1 text-[14px] italic text-muted">“{text}” · asked again</span>;
  return (
    <span className={`font-indic inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[15px] font-semibold ${m.cls}`}>
      {m.icon}
      {m.label}
    </span>
  );
}

function mmss(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function humanDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m} min ${s % 60} s` : `${s} s`;
}
