import { NextResponse } from "next/server";
import { generateInvoicePdfBytes } from "@/lib/billing/pdf";
import { getAuthenticatedAdmin } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getOrderByIdAndToken,
  getOrderWithDetailsById,
  getRestaurantSettings,
} from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const url = new URL(request.url);
    const token = url.searchParams.get("token") || "";

    const supabase = createServiceRoleClient();
    let order = token
      ? await getOrderByIdAndToken(supabase, orderId, token)
      : null;

    // Allow authenticated admin to download any bill PDF without customer token
    if (!order) {
      const admin = await getAuthenticatedAdmin();
      if (admin) {
        order = await getOrderWithDetailsById(supabase, orderId);
      }
    }

    if (!order) {
      return NextResponse.json(
        { error: "Access denied. Valid order token or admin session required." },
        { status: 403 }
      );
    }

    const settings = await getRestaurantSettings(supabase);
    const pdfBytes = generateInvoicePdfBytes(order, settings);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${order.invoice_number}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/orders/[orderId]/bill/pdf error:", err);
    return NextResponse.json(
      { error: "Unable to generate PDF invoice." },
      { status: 500 }
    );
  }
}
