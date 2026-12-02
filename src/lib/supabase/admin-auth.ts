import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";
import type { AdminUser } from "@/types/database";

export async function getAuthenticatedAdmin(): Promise<AdminUser | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;

    const serviceClient = createServiceRoleClient();
    const { data: adminProfile, error: profileError } = await serviceClient
      .from("admin_users")
      .select("*")
      .eq("id", user.id)
      .eq("is_active", true)
      .single();

    if (profileError || !adminProfile) return null;
    return adminProfile as AdminUser;
  } catch {
    return null;
  }
}

export async function requireAdminPage(): Promise<AdminUser> {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    redirect("/admin/login");
  }
  return admin;
}

export async function requireAdminApi(): Promise<
  { admin: AdminUser; errorResponse: null } | { admin: null; errorResponse: Response }
> {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return {
      admin: null,
      errorResponse: Response.json(
        { error: "Unauthorized. Admin authentication required." },
        { status: 401 }
      ),
    };
  }
  return { admin, errorResponse: null };
}
