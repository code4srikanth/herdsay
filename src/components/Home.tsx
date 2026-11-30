"use client";
// The whole product on one page: herd (left) · the selected cow, live (centre) · the
// labourer's phone (right). Any number of cows. Every visitor has their own farm.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal, Plus, RotateCcw, Search, ShieldCheck, X } from "lucide-react";
import { CowAvatar, Logo } from "./brand";
import { CowDetail, PILL } from "./CowDetail";
import { AddCow } from "./AddCow";
import { PhonePanel } from "./PhoneModal";
import { useLive } from "./useLive";
import { unlockAudio } from "./ringtone";
import { loadHindiVoice, unlockSpeech } from "./voice";
import type { DashboardState } from "@/lib/state";

type Cow = DashboardState["cows"][number];
const RANK: Record<string, number> = { URGENT: 0, CHECK_COLLAR: 1, WATCH: 2, NORMAL: 3 };
type View = { kind: "cow"; id: string } | { kind: "farm" } | { kind: "add" };

export function Home() {
  const { data, error, refresh } = useLive<DashboardState>("/api/state");
  const [view, setView] = useState<View | null>(null);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState(false);
  const [intro, setIntro] = useState(false);

  // server clock offset, so "N s ago" is honest on any laptop
  const offset = useRef(0);
  useEffect(() => {
    if (data) offset.current = Date.parse(data.now) - Date.now();
  }, [data]);
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  // any click on the page unlocks sound + speech, so the phone can ring by itself
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      unlockSpeech();
      void loadHindiVoice();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => setIntro(localStorage.getItem("herdsay.intro") !== "off"), []);

  const cows = useMemo(() => {
    if (!data) return [];
    return [...data.cows].sort((a, b) => RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name));
  }, [data]);

  // initial selection: ?cow=… or the first cow due to calve, else the first cow
  useEffect(() => {
    if (!data || view) return;
    const q = new URLSearchParams(window.location.search).get("cow");
    const pick = data.cows.find((c) => c.id === q) ?? data.cows.find((c) => c.calvingDueDays !== null && c.calvingDueDays >= 0) ?? data.cows[0];
    setView(pick ? { kind: "cow", id: pick.id } : { kind: "add" });
  }, [data, view]);
  // a vanished cow (after reset) → back to the first one
  useEffect(() => {
    if (data && view?.kind === "cow" && !data.cows.some((c) => c.id === view.id)) setView(data.cows[0] ? { kind: "cow", id: data.cows[0].id } : { kind: "add" });
  }, [data, view]);

  const select = useCallback((id: string) => {
    setView({ kind: "cow", id });
    const u = new URL(window.location.href);
    u.searchParams.set("cow", id);
    window.history.replaceState(null, "", u);
  }, []);

  if (!data || !view) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-ink">
        <Logo size={56} className="animate-breathe" />
        <div className="text-[15px] text-muted">{error ? "Can’t reach the farm." : "Opening your farm…"}</div>
        {error && (
          <button onClick={() => void refresh()} className="rounded-full bg-text px-4 py-1.5 text-[14px] text-ink">
            Retry
          </button>
        )}
      </div>
    );
  }

  const selected = view.kind === "cow" ? data.cows.find((c) => c.id === view.id) ?? null : null;
  const ringingCowId = data.alerts.find((a) => a.calls.some((c) => c.status === "RINGING"))?.cowId ?? null;
  const shown = query ? cows.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())) : cows;
  const needs = shown.filter((c) => c.status !== "NORMAL");
  const calm = shown.filter((c) => c.status === "NORMAL");

  async function reset() {
    setMenu(false);
    await fetch("/api/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario: "reset" }) });
    setView(null);
    void refresh();
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-ink">
      {/* ── top bar */}
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line px-5">
        <div className="flex items-center gap-2.5">
          <Logo size={24} />
        </div>
        <button onClick={() => setView({ kind: "farm" })} className="rounded-full px-3 py-1 text-[14px] text-muted hover:bg-surface2 hover:text-text">
          {data.farm.name} · {data.farm.village}, {data.farm.state}
        </button>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-[12px] text-faint md:inline-flex">
            <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-calm" /> Live · collars report every minute
          </span>
          <span className="text-[14px]">{data.vet.name}</span>
          <label className="relative">
            <span className="sr-only">Language</span>
            <select
              value={data.vet.language}
              onChange={async (e) => {
                await fetch("/api/farm", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: e.target.value }) });
                void refresh();
              }}
              title="Language for calls and the vet's summary"
              className="font-indic h-8 cursor-pointer rounded-full border border-line bg-surface2 px-3 text-[13px] text-text outline-none hover:border-white/30"
            >
              {data.vetLanguages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
          </label>
          <div className="relative">
            <button onClick={() => setMenu((m) => !m)} aria-label="Menu" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface2 hover:text-text">
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
                <button onClick={() => void reset()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[14px] hover:bg-surface2">
                  <RotateCcw size={15} /> Reset my farm
                </button>
                <div className="px-3 pb-1.5 pt-1 text-[12px] leading-snug text-faint">
                  This farm is yours alone — other visitors have their own. Voice: {data.mode.stt === "wispr" ? "Wispr Flow" : "browser speech recognition"}.
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* ── herd */}
        <nav className="flex min-h-0 w-[280px] shrink-0 flex-col border-r border-line">
          <div className="flex items-center px-4 pb-2 pt-4">
            <span className="label">Herd · {cows.length}</span>
          </div>
          {cows.length > 8 && (
            <div className="px-3 pb-2">
              <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-muted focus-within:border-white/30">
                <Search size={15} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a cow" className="w-full bg-transparent text-[14px] text-text outline-none placeholder:text-faint" />
              </label>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {needs.length > 0 && <Group label={`Needs you · ${needs.length}`} />}
            {needs.map((c) => (
              <CowRow key={c.id} cow={c} active={selected?.id === c.id} ringing={ringingCowId === c.id} onClick={() => select(c.id)} />
            ))}
            {calm.length > 0 && needs.length > 0 && <Group label={`Calm · ${calm.length}`} />}
            {calm.map((c) => (
              <CowRow key={c.id} cow={c} active={selected?.id === c.id} ringing={ringingCowId === c.id} onClick={() => select(c.id)} />
            ))}
          </div>
          <div className="border-t border-line p-2">
            <button
              onClick={() => setView({ kind: "add" })}
              className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-medium transition ${view.kind === "add" ? "bg-text text-ink" : "bg-surface2 text-text hover:bg-[#222a26]"}`}
            >
              <Plus size={16} /> Add cow
            </button>
          </div>
        </nav>

        {/* ── centre */}
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {intro && view.kind === "cow" && selected && (
            <div className="mx-auto mt-5 flex max-w-[860px] items-start gap-3 px-8">
              <div className="flex flex-1 items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-[14px] leading-snug text-muted">
                <span>
                  Every cow wears a collar. <span className="text-text">You are the collar.</span> Pick a situation below for {selected.name}, and Herdsay decides whether to phone {selected.labourer.name}. If it calls, his phone appears on the right and you answer as him.
                </span>
                <button
                  onClick={() => {
                    localStorage.setItem("herdsay.intro", "off");
                    setIntro(false);
                  }}
                  aria-label="Dismiss"
                  className="ml-auto text-faint hover:text-text"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
          {view.kind === "cow" && selected && <CowDetail cowId={selected.id} state={data} serverNow={serverNow} onSelect={select} />}
          {view.kind === "add" && <AddCow state={data} onDone={(id) => (id ? select(id) : setView(selected ? { kind: "cow", id: selected.id } : { kind: "farm" }))} />}
          {view.kind === "farm" && <FarmOverview state={data} onSelect={select} />}
        </main>

        {/* ── the labourer's phone: only while a call is on */}
        <PhonePanel data={data} />
      </div>
    </div>
  );
}

function Group({ label }: { label: string }) {
  return <div className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{label}</div>;
}

function CowRow({ cow, active, ringing, onClick }: { cow: Cow; active: boolean; ringing: boolean; onClick: () => void }) {
  const pill = cow.status !== "NORMAL" ? PILL[cow.status] : null;
  const due = cow.calvingDueDays;
  return (
    <button
      onClick={onClick}
      className={`relative mb-1 flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${active ? "bg-surface2" : "hover:bg-surface"} ${ringing ? "animate-glow" : ""}`}
      style={ringing ? { boxShadow: `0 0 0 1.5px ${cow.colour}, 0 0 24px ${cow.colour}66` } : active ? { boxShadow: `inset 3px 0 0 ${cow.colour}` } : undefined}
    >
      <CowAvatar cow={cow} size={40} ring={2} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[15px] font-medium">{cow.name}</span>
          <span className="truncate text-[12px] text-faint">{cow.breed}</span>
        </span>
        <span className="block truncate text-[12px] text-muted">
          {due !== null && due >= -2 && due <= 30 ? (
            `Due in ${due} d`
          ) : (
            <>
              {cow.labourer.name} · <span className="font-indic">{cow.labourer.languageName?.native}</span>
            </>
          )}
        </span>
      </span>
      {pill ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>{pill.label}</span> : <span className="shrink-0 text-[11px] text-faint">Calm</span>}
    </button>
  );
}

function FarmOverview({ state, onSelect }: { state: DashboardState; onSelect: (id: string) => void }) {
  const calm = state.cows.filter((c) => c.status === "NORMAL").length;
  const held = state.alerts.filter((a) => a.calls.length === 0).length;
  const calls = state.alerts.filter((a) => a.calls.length > 0).length;
  return (
    <div className="mx-auto max-w-[860px] px-8 py-8">
      <div className="text-[13px] text-faint">
        {state.farm.village}, {state.farm.district}, {state.farm.state}
      </div>
      <h1 className="mt-1 text-[32px] font-semibold tracking-tight">{calm === state.cows.length ? `All ${state.cows.length} cows calm.` : `${state.cows.length - calm} of ${state.cows.length} cows need you.`}</h1>
      <div className="mt-6 grid grid-cols-3 gap-3">
        <Stat label="Cows" value={state.cows.length} />
        <Stat label="Calls made" value={calls} />
        <Stat label="Alarms held back" value={held} icon={<ShieldCheck size={16} className="text-calm" />} />
      </div>
      <div className="mt-8">
        <div className="label mb-2">Labourers</div>
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4">
          {state.labourers.map((l) => (
            <div key={l.id} className="flex h-12 items-center gap-3 text-[14px]">
              <span className="font-medium">{l.name}</span>
              <span className="font-indic text-muted">{l.languageName?.native}</span>
              <span className="text-faint">from {l.homeState}</span>
              <span className={`ml-auto text-[12px] ${l.voice ? "text-calm" : "text-faint"}`}>{l.language === "hi" ? "voice call ready" : "voice call ready · answers in own language"}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-8">
        <div className="label mb-2">Earlier today</div>
        {state.alerts.length === 0 && <div className="text-[14px] text-muted">Nothing yet. Pick a cow and send what her collar would.</div>}
        <div className="divide-y divide-line">
          {state.alerts.slice(0, 12).map((a) => (
            <button key={a.id} onClick={() => onSelect(a.cowId)} className="flex h-12 w-full items-center gap-3 text-left hover:bg-surface">
              <CowAvatar cow={{ name: a.cowName, colour: a.cowColour, photoUrl: a.cowPhoto }} size={28} ring={2} />
              <span className="text-[14px]">{a.cowName}</span>
              <span className="text-[13px] text-muted">· {a.reasons[0]}</span>
              <span className="ml-auto shrink-0 rounded-full bg-surface2 px-2.5 py-0.5 text-[12px] text-muted">
                {a.calls[0] ? (a.calls[0].status === "MISSED" ? "Call missed" : `Called ${a.labourerName}`) : "Held back"}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-1.5 text-[12px] text-faint">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-[28px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}
