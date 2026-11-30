"use client";
// Add a cow. She gets the next collar, a colour, a labourer and 7 days of collar history.
import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { CowAvatar } from "./brand";
import type { DashboardState } from "@/lib/state";

const COLOURS = ["#1E88FF", "#F28C28", "#E0409A", "#14A3A3", "#9B6BFF", "#E8E2D4", "#7C8DA6", "#A0704C"];
const BREEDS = ["HF cross", "Jersey cross", "Gir", "Sahiwal", "Red Sindhi", "Tharparkar", "Murrah buffalo", "Desi"];

export function AddCow({ state, onDone }: { state: DashboardState; onDone: (id?: string) => void }) {
  const used = new Set(state.cows.map((c) => c.colour));
  const order = useMemo(() => [...COLOURS.filter((c) => !used.has(c)), ...COLOURS.filter((c) => used.has(c))], [state.cows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [name, setName] = useState("");
  const [nameLocal, setNameLocal] = useState("");
  const [breed, setBreed] = useState(BREEDS[0]);
  const [age, setAge] = useState("4");
  const [parity, setParity] = useState("1");
  const [colour, setColour] = useState(order[0]);
  const [due, setDue] = useState("");
  const [labourerId, setLabourerId] = useState(state.labourers[0]?.id ?? "new");
  const [lab, setLab] = useState({ name: "", nameLocal: "", language: "hi", homeState: "" });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const next = Math.max(0, ...state.cows.map((c) => Number(c.collarLabel.match(/(\d+)$/)?.[1] ?? 0))) + 1;
  const collar = `HS-C-${String(next).padStart(3, "0")}`;
  const chosenLang = labourerId === "new" ? state.languages.find((l) => l.code === lab.language) : state.labourers.find((l) => l.id === labourerId);

  async function save() {
    setBusy(true);
    setErrors([]);
    const res = await fetch("/api/cows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        nameLocal,
        breed,
        ageYears: Number(age),
        parity: Number(parity),
        colour,
        calvingDueDays: due === "" ? null : Number(due),
        ...(labourerId === "new" ? { labourer: lab } : { labourerId }),
      }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErrors(j.errors ?? [j.error ?? "Could not add her."]);
    onDone(j.id);
  }

  const input = "h-10 w-full rounded-lg border border-line bg-surface2 px-3 text-[14px] outline-none focus:border-white/40";
  return (
    <div className="mx-auto max-w-[640px] px-8 py-8">
      <div className="flex items-center gap-4">
        <CowAvatar cow={{ name: name || "New cow", colour, photoUrl: null }} size={64} ring={3} />
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">{name || "Add a cow"}</h1>
          <div className="text-[13px] text-muted">Collar {collar} · her normal is built from 7 days of collar history</div>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        <Field label="Name">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Radha" className={input} />
        </Field>
        <Field label="Her name as the labourer says it" hint="optional · in their script, so the voice says it right">
          <input value={nameLocal} onChange={(e) => setNameLocal(e.target.value)} placeholder="e.g. राधा" className={`${input} font-indic`} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Breed">
            <select value={breed} onChange={(e) => setBreed(e.target.value)} className={input}>
              {BREEDS.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </Field>
          <Field label="Age (years)">
            <input type="number" min={1} max={25} value={age} onChange={(e) => setAge(e.target.value)} className={input} />
          </Field>
          <Field label="Calvings">
            <input type="number" min={0} max={15} value={parity} onChange={(e) => setParity(e.target.value)} className={input} />
          </Field>
        </div>
        <Field label="Collar colour">
          <div className="flex gap-2">
            {order.map((c) => (
              <button key={c} onClick={() => setColour(c)} aria-label={c} className="flex h-9 w-9 items-center justify-center rounded-full transition" style={{ background: c, boxShadow: colour === c ? `0 0 0 2px #0A0D0C, 0 0 0 4px ${c}` : undefined, opacity: used.has(c) && colour !== c ? 0.45 : 1 }}>
                {colour === c && <Check size={16} className="text-ink" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Expected calving" hint="optional · vet-confirmed · this is what lets Herdsay phone for calving trouble">
          <div className="flex items-center gap-2">
            <span className="text-[14px] text-muted">in</span>
            <input type="number" min={-2} max={300} value={due} onChange={(e) => setDue(e.target.value)} placeholder="—" className={`${input} w-24`} />
            <span className="text-[14px] text-muted">days · leave empty if not pregnant</span>
          </div>
        </Field>
        <Field label="Looked after by">
          <select value={labourerId} onChange={(e) => setLabourerId(e.target.value)} className={input}>
            {state.labourers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.languageName?.native} ({l.languageName?.en})
              </option>
            ))}
            <option value="new">+ New labourer…</option>
          </select>
        </Field>
        {labourerId === "new" && (
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-4">
            <Field label="Labourer's name">
              <input value={lab.name} onChange={(e) => setLab({ ...lab, name: e.target.value })} placeholder="e.g. Mohan" className={input} />
            </Field>
            <Field label="Name in their script" hint="optional">
              <input value={lab.nameLocal} onChange={(e) => setLab({ ...lab, nameLocal: e.target.value })} placeholder="e.g. मोहन" className={`${input} font-indic`} />
            </Field>
            <Field label="Language">
              <select value={lab.language} onChange={(e) => setLab({ ...lab, language: e.target.value })} className={input}>
                {state.languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native} · {l.en}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="From">
              <input value={lab.homeState} onChange={(e) => setLab({ ...lab, homeState: e.target.value })} placeholder="e.g. Jharkhand" className={input} />
            </Field>
          </div>
        )}
        {chosenLang && (
          <div className={`text-[13px] ${chosenLang.voice ? "text-calm" : "text-muted"}`}>
            Voice call ready: {name || "she"} asks in हिन्दी, and the labourer can answer in their own language.
          </div>
        )}
        {errors.length > 0 && (
          <div className="rounded-xl bg-urgent/15 px-4 py-3 text-[14px]">
            {errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        )}
        <div className="flex gap-2 pt-2">
          <button onClick={() => void save()} disabled={busy} className="h-11 rounded-xl bg-text px-5 text-[14px] font-semibold text-ink disabled:opacity-60">
            {busy ? "Fitting her collar…" : "Add her to the herd"}
          </button>
          <button onClick={() => onDone()} className="h-11 rounded-xl px-4 text-[14px] text-muted hover:text-text">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="block">
      <span className="mb-1.5 flex items-baseline gap-2 text-[13px] text-muted">
        {label}
        {hint && <span className="text-[12px] text-faint">{hint}</span>}
      </span>
      {children}
    </div>
  );
}
