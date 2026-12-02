import {
  PaymentsClient,
  type HydratedPaymentRow,
  type PaymentAuditRow,
} from "@/components/admin/PaymentsClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  const supabase = createServiceRoleClient();
  const [settings, paymentsRes, auditRes] = await Promise.all([
    getRestaurantSettings(supabase),
    supabase
      .from("payments")
      .select(
        "*, orders(id, order_number, invoice_number, table_number_snapshot, customer_phone, order_status)"
      )
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("payment_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return (
    <PaymentsClient
      initialPayments={(paymentsRes.data ?? []) as HydratedPaymentRow[]}
      initialAuditLogs={(auditRes.data ?? []) as PaymentAuditRow[]}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
