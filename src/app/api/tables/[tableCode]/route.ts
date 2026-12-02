import { NextResponse } from "next/server";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getMenuContextByTableCode } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ tableCode: string }> }
) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `table-menu:${ip}`,
    60,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const { tableCode } = await context.params;
    const data = await getMenuContextByTableCode(supabase, tableCode);

    if (!data.table) {
      return NextResponse.json(
        { error: "Table QR code is inactive or invalid.", code: "INVALID_TABLE" },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/tables/[tableCode] error:", err);
    return NextResponse.json(
      { error: "Unable to load table menu." },
      { status: 500 }
    );
  }
}
