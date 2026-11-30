"use client";
// The labourer's phone — the same phone as before; only *when* it shows is different.
// Hidden until a call starts (a collar situation, or the vet's Call button) and removed
// as soon as the call is cut or finishes.
import { useEffect, useMemo, useState } from "react";
import { CallScreen } from "./CallScreen";
import type { DashboardState } from "@/lib/state";

const live = (s?: string) => s === "RINGING" || s === "IN_PROGRESS";

export function PhonePanel({ data }: { data: DashboardState }) {
  const [callId, setCallId] = useState<string | null>(null);
  const [gone, setGone] = useState<Set<string>>(new Set());

  // show the phone as soon as one of this farm's cows starts calling
  useEffect(() => {
    if (callId) return;
    for (const a of data.alerts)
      for (const c of a.calls)
        if (live(c.status) && !gone.has(c.id)) {
          setCallId(c.id);
          return;
        }
  }, [data, callId, gone]);

  const current = useMemo(() => {
    if (!callId) return null;
    for (const a of data.alerts) for (const c of a.calls) if (c.id === callId) return { alert: a, call: c };
    return null;
  }, [data, callId]);

  if (!callId) return null;
  const id = callId;
  const a = current?.alert;
  const remove = () => {
    setGone((g) => new Set(g).add(id));
    setCallId(null);
  };

  return (
    <aside className="flex w-[380px] shrink-0 animate-fadein flex-col items-center justify-center border-l border-line py-4">
      <div className="mb-2 flex w-[340px] items-center gap-2 px-2 text-[13px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-calm" />
        {a ? (
          <>
            {a.labourerName}&rsquo;s phone
          </>
        ) : (
          "Labourer's phone"
        )}
      </div>
      <div
        className="relative overflow-hidden rounded-[44px] border-[9px] border-[#050506] bg-black"
        style={{ width: 340, height: "min(736px, calc(100dvh - 120px))", boxShadow: "0 30px 80px -20px rgba(0,0,0,0.8)" }}
      >
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-2 z-50 h-[28px] w-[100px] -translate-x-1/2 rounded-full bg-black" />
        <CallScreen
          key={id}
          callId={id}
          serverStatus={current?.call.status}
          onHangUp={remove}
          onDone={remove}
        />
      </div>
    </aside>
  );
}
