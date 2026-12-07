import { NextResponse } from "next/server";
import { foundingTaken } from "@/lib/billing";
import { foundingLeft, FOUNDING_SPOTS } from "@/lib/founding";

// How many Singularity founding spots are left, for the plan lists (app/HeaderMenus.js useFounding). Public: it is the same number
// the plans show. Cached a minute at the edge.
export async function GET() {
  const left = foundingLeft(await foundingTaken());
  return NextResponse.json({ left, spots: FOUNDING_SPOTS }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
