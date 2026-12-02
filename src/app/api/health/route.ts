import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "The Pizza Vibes",
    timestamp: new Date().toISOString(),
  });
}
