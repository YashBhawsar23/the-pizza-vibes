import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  return NextResponse.json({
    admin: {
      id: admin.id,
      email: admin.email,
      full_name: admin.full_name,
      role: admin.role,
    },
  });
}
