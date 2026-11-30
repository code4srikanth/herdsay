import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { modeInfo } from "@/lib/state";

export const dynamic = "force-dynamic";

export async function GET() {
  let db = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    db = "down";
  }
  return NextResponse.json({
    ok: db === "ok",
    db,
    ...modeInfo(),
    adapters: {
      stt: [
        { name: "wispr", active: modeInfo().stt === "wispr", needs: "WISPR_API_KEY" },
        { name: "browser (Web Speech API, hi-IN)", active: true, needs: null },
      ],
      tts: [{ name: "browser speechSynthesis (hi-IN)", active: true, needs: null }],
      conversation: [{ name: "scripted (calving_trouble.hi)", active: true, needs: null }],
    },
  });
}
