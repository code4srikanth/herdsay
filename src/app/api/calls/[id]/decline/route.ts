import { NextResponse } from "next/server";
import { CallError, declineCall } from "@/lib/calls";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    await declineCall(params.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof CallError ? e.httpStatus : 500 });
  }
}
