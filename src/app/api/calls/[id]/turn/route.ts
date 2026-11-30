// Labourer answer → next cow line(s).
// Body: { text, source: "voice" | "button", sttProvider?, confidence? }
// For buttons, text is "yes" | "no" | "unknown".
import { NextResponse } from "next/server";
import { CallError, labourerTurn } from "@/lib/calls";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const body = (await req.json().catch(() => null)) as {
    text?: unknown;
    source?: unknown;
    sttProvider?: unknown;
    confidence?: unknown;
  } | null;
  if (!body || typeof body.text !== "string" || (body.source !== "voice" && body.source !== "button")) {
    return NextResponse.json({ error: 'body: { text: string, source: "voice" | "button" }' }, { status: 400 });
  }
  try {
    const r = await labourerTurn(params.id, {
      text: body.text.slice(0, 500),
      source: body.source,
      sttProvider: typeof body.sttProvider === "string" ? body.sttProvider : undefined,
      confidence: typeof body.confidence === "number" ? body.confidence : undefined,
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof CallError ? e.httpStatus : 500 });
  }
}
