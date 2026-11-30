// The AI call ended: transcript in, answers and the vet's summary out.
import { NextResponse } from "next/server";
import { finishAgentCall, type LiveLine } from "@/lib/agentCall";
import { CallError } from "@/lib/calls";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const body = (await req.json().catch(() => ({}))) as { conversationId?: string | null; lines?: LiveLine[] };
  try {
    return NextResponse.json(await finishAgentCall(params.id, body.conversationId ?? null, (body.lines ?? []).slice(0, 200)));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof CallError ? e.httpStatus : 500 });
  }
}
