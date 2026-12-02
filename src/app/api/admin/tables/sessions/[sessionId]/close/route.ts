import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { OrderValidationError } from "@/services/order-pricing";
import { closeTableSessionAdmin } from "@/services/order-service";

export const dynamic = "force-dynamic";

const closeSessionSchema = z.object({
  forceClose: z.boolean().optional().default(false),
  closeNote: z.string().trim().max(250).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { sessionId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = closeSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid session close payload." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const session = await closeTableSessionAdmin(supabase, {
      sessionId,
      adminUserId: admin.id,
      forceClose: parsed.data.forceClose,
      closeNote: parsed.data.closeNote,
    });

    return NextResponse.json({ session });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/admin/tables/sessions/[sessionId]/close error:", err);
    return NextResponse.json(
      { error: "Unable to close table session." },
      { status: 500 }
    );
  }
}
