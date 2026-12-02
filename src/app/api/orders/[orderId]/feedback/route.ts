import { NextResponse } from "next/server";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { feedbackSchema } from "@/lib/validations/schemas";
import { getOrderByIdAndToken } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `feedback:${ip}`,
    15,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid feedback submission." },
        { status: 400 }
      );
    }

    const order = await getOrderByIdAndToken(
      supabase,
      orderId,
      parsed.data.accessToken
    );

    if (!order) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 403 }
      );
    }

    if (order.order_status !== "COMPLETED") {
      return NextResponse.json(
        { error: "Feedback can be submitted once your order is completed." },
        { status: 409 }
      );
    }

    if (order.feedback) {
      return NextResponse.json(
        { error: "Feedback has already been submitted for this order." },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from("customer_feedback")
      .insert({
        order_id: order.id,
        table_id: order.table_id,
        food_rating: parsed.data.foodRating,
        service_rating: parsed.data.serviceRating,
        overall_rating: parsed.data.overallRating,
        comment: parsed.data.comment?.trim() || null,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Feedback has already been submitted for this order." },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json({ feedback: data }, { status: 201 });
  } catch (err) {
    console.error("POST /api/orders/[orderId]/feedback error:", err);
    return NextResponse.json(
      { error: "Unable to save feedback." },
      { status: 500 }
    );
  }
}
