import { NextResponse } from "next/server";
import { dashboardState } from "@/lib/state";
import { currentFarm } from "@/lib/farm";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await dashboardState(await currentFarm()));
}
