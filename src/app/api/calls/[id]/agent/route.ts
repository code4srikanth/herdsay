// Answer a call with the AI agent: returns the ElevenLabs signed URL and the brief Meta wrote.
// { mode: "script" } when ElevenLabs is not set up — the phone then runs the scripted call.
import { NextResponse } from "next/server";
import { startAgentCall } from "@/lib/agentCall";
import { CallError } from "@/lib/calls";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const r = await startAgentCall(params.id);
    if (!r) return NextResponse.json({ mode: "script" });
    return NextResponse.json({ mode: "agent", ...r });
  } catch (e) {
    console.warn("[agent] start failed:", (e as Error).message);
    // never leave the labourer on a dead line: fall back to the scripted call
    if (e instanceof CallError) return NextResponse.json({ error: e.message }, { status: e.httpStatus });
    return NextResponse.json({ mode: "script", reason: (e as Error).message });
  }
}
