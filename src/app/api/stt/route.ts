// Audio → text. Body: { audio: <base64 16 kHz mono WAV>, language?: "hi" }.
// Uses Wispr Flow when WISPR_API_KEY is set; otherwise answers 501 and the call screen
// keeps using the browser's own speech recognition.
import { NextResponse } from "next/server";
import { transcribeWispr, wisprConfigured } from "@/lib/adapters/stt/wispr";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!wisprConfigured()) {
    return NextResponse.json({ error: "WISPR_API_KEY not set — using browser speech recognition", fallback: true }, { status: 501 });
  }
  const { audio, language } = (await req.json().catch(() => ({}))) as { audio?: string; language?: string };
  if (!audio || typeof audio !== "string") return NextResponse.json({ error: "audio (base64 WAV) required" }, { status: 400 });
  if (audio.length > 25 * 1024 * 1024 * 1.37) return NextResponse.json({ error: "audio too large" }, { status: 413 });
  try {
    const r = await transcribeWispr(audio, language || "hi");
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, fallback: true }, { status: 502 });
  }
}
