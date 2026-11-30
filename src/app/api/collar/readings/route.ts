// Ingestion endpoint. A real collar (or its gateway) POSTs here — the simulator uses
// the very same path. Body: one reading, an array, or { readings: [...] }.
import { NextResponse } from "next/server";
import { ingestReading } from "@/lib/ingest";
import type { RawReading } from "@/lib/alert-engine";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }
  const list: RawReading[] = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { readings?: unknown }).readings)
      ? (body as { readings: RawReading[] }).readings
      : [body as RawReading];

  if (list.length === 0 || list.length > 500) {
    return NextResponse.json({ error: "send 1–500 readings" }, { status: 400 });
  }

  const results = [];
  for (const r of list) results.push(await ingestReading(r));

  if (list.length === 1 && results[0].status === "rejected") {
    return NextResponse.json(results[0], { status: results[0].httpStatus });
  }
  const anyStored = results.some((r) => r.status === "stored");
  return NextResponse.json({ results }, { status: anyStored ? 200 : 400 });
}
