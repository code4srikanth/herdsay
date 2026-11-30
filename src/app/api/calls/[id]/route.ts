import { NextResponse } from "next/server";
import { CallError, getCall } from "@/lib/calls";
import { LANGUAGE_NAMES } from "@/lib/herd";
import { spokenName } from "@/lib/names";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { call, state, prompt } = await getCall(params.id);
    return NextResponse.json({
      id: call.id,
      status: call.status,
      language: call.language,
      cow: { id: call.cow.id, name: call.cow.name, breed: call.cow.breed, colour: call.cow.colour, photoUrl: call.cow.photoUrl, nameLocal: spokenName(call.cow.name, call.cow.nameLocal, call.language) },
      labourer: { name: call.labourer.name, nameLocal: spokenName(call.labourer.name, call.labourer.nameLocal, call.language), language: call.labourer.language, languageName: LANGUAGE_NAMES[call.labourer.language] },
      step: state.step,
      buttonsOnly: state.buttonsOnly,
      prompt,
      createdAt: call.createdAt.toISOString(),
      turns: call.turns.map((t) => ({ speaker: t.speaker, text: t.text, textRoman: t.textRoman, parsed: t.parsed })),
    });
  } catch (e) {
    const status = e instanceof CallError ? e.httpStatus : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
