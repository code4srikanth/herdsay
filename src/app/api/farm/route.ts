// Farm settings: the vet's language. Calls (what the cow says, what the phone shows) and
// the vet's summary follow it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentFarm } from "@/lib/farm";
import { CALL_LANGUAGES } from "@/lib/conversation/engine";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const farmId = await currentFarm();
  const { language } = (await req.json().catch(() => ({}))) as { language?: string };
  if (!language || !CALL_LANGUAGES.includes(language)) {
    return NextResponse.json({ error: `language must be one of ${CALL_LANGUAGES.join(", ")}` }, { status: 400 });
  }
  await prisma.vet.updateMany({ where: { farmId }, data: { language } });
  emit({ kind: "reset", farmId });
  return NextResponse.json({ ok: true, language });
}
