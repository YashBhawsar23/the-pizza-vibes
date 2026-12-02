import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid category ordering payload." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    await Promise.all(
      parsed.data.orderedIds.map((id, index) =>
        supabase
          .from("menu_categories")
          .update({ display_order: index + 1 })
          .eq("id", id)
      )
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/admin/categories/reorder error:", err);
    return NextResponse.json(
      { error: "Failed to reorder categories." },
      { status: 500 }
    );
  }
}
