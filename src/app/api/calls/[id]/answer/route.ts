import { NextResponse } from "next/server";
import { answerCall, CallError } from "@/lib/calls";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    return NextResponse.json(await answerCall(params.id));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof CallError ? e.httpStatus : 500 });
  }
}
