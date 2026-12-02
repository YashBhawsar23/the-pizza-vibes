# The Pizza Vibes — Setup, Deployment & Testing Guide

## 1. Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env.local`:**
   Copy `.env.example` to `.env.local` and populate your Supabase keys:
   ```bash
   cp .env.example .env.local
   ```
   Required variables:
   - `NEXT_PUBLIC_APP_URL` (`http://localhost:3000` locally, your Vercel URL in production)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never expose to client)
   - `PAYMENT_SANDBOX_SECRET` (random 32+ char string)

3. **Run Database Migrations & Seed Data:**
   In your Supabase project SQL Editor (or via Supabase CLI):
   1. Run `supabase/migrations/0001_initial_schema.sql`
   2. Run `supabase/migrations/0002_rls_and_realtime.sql`
   3. Run `supabase/migrations/0003_security_tx_and_indexes.sql`
   4. (Optional for dev/demo) Run `supabase/seed.sql`
   5. Before going live in production, run `supabase/remove_seed.sql` to delete demo menu categories/items and enter your real menu via `/admin/menu`.

4. **Start the dev server:**
   ```bash
   npm run dev
   ```

---

## 2. Admin Account Setup (Supabase Auth)

There is no public admin signup. To create the restaurant owner account:

1. Open **Supabase Dashboard → Authentication → Users → Add User** and create the owner's email & password (mark Auto Confirm User = true).
2. Copy the created user's `UUID`.
3. Insert the owner into `admin_users` via the Supabase SQL Editor:
   ```sql
   INSERT INTO admin_users (id, email, full_name, role, is_active)
   VALUES (
     'PASTE-AUTH-USER-UUID-HERE',
     'owner@thepizzavibes.in',
     'Owner Name',
     'owner',
     TRUE
   );
   ```
4. Sign in at `/admin/login`.

---

## 3. Payment Gateway Setup (Razorpay UPI + Sandbox Mode)

- **Sandbox / Test Mode (Default):**
  When `PAYMENT_PROVIDER_MODE=sandbox` (or Razorpay keys are left empty), the checkout presents a clearly labelled **Sandbox / Test Payment Mode** modal that verifies real server-side HMAC-SHA256 signatures and supports testing both successful and failed UPI payments.
- **Live Razorpay UPI Mode:**
  1. Create a Razorpay account and generate `Key ID` and `Key Secret`.
  2. Configure a Razorpay Webhook pointing to `https://yourdomain.com/api/webhooks/payments` with events `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and copy the Webhook Secret.
  3. Set in `.env.local` / Vercel:
     ```env
     PAYMENT_PROVIDER_MODE=razorpay
     NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_...
     RAZORPAY_KEY_ID=rzp_live_...
     RAZORPAY_KEY_SECRET=...
     RAZORPAY_WEBHOOK_SECRET=...
     ```

---

## 4. WhatsApp Bill Sharing

- Every digital bill page (`/order/[orderId]/bill`) generates a pre-filled `https://wa.me/...` link containing the itemized bill, GST breakdown, total, and direct link to view/download the PDF invoice.
- Guests can download the formatted tax invoice PDF directly via `/api/orders/[orderId]/bill/pdf?token=...`.
- *(Note: `wa.me` links pre-fill text messages and cannot auto-attach a PDF file. Automatic background PDF delivery requires integrating the official WhatsApp Business Platform API as an extension.)*

---

## 5. QR Code Generation

1. Log in to `/admin/tables`.
2. Add or edit tables (each table receives a unique, unguessable `qr_token`—never raw sequential IDs).
3. Click **QR & Print** on any table to preview, download as **PNG** or **SVG**, or print a table tent card.
4. Use **Regenerate** at any time to invalidate a lost/damaged QR code and issue a new token.

---

## 6. Vercel Production Deployment

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import the project in **Vercel**.
3. Add all environment variables from `.env.example` into Vercel Project Settings (Production & Preview).
4. Set `NEXT_PUBLIC_APP_URL` to your production domain (e.g. `https://order.thepizzavibes.in`).
5. Deploy!

---

## 7. Automated & Manual Testing Checklist

Run automated unit & business-logic integration tests:
```bash
npm test
```

Manual E2E verification against a live Supabase project:
- [ ] **TEST 1:** Scan Table 01 QR (`/menu/TBL01-...`) and place order → appears in `/admin/orders` with `Table 01`.
- [ ] **TEST 2:** Select Pay at Counter → order created with `payment_status = PENDING`.
- [ ] **TEST 3:** Owner clicks **Mark Counter Payment Paid** → `payment_status` becomes `PAID` and audit log is recorded.
- [ ] **TEST 4:** Pay Online via Sandbox / Razorpay Test UPI → server verifies HMAC signature and marks `PAID`.
- [ ] **TEST 5 & 6:** Owner moves order `PLACED → PREPARING → READY` → customer `/order/[id]/tracking` updates live without refresh.
- [ ] **TEST 7:** Two guests scan Table 04 QR and place separate orders → two independent order numbers under one OPEN `table_session`, combined due shown in `/admin/tables`.
- [ ] **TEST 8:** Owner marks item Out of Stock in `/admin/menu` → customer cannot add or submit it.
- [ ] **TEST 9:** Owner changes item price → applies to new orders only; historical orders preserve snapshot prices.
- [ ] **TEST 10:** Order reaches `COMPLETED` → customer submits feedback → appears in `/admin/feedback`, Google Review CTA always visible.
- [ ] **TEST 11:** Customer downloads bill PDF → valid formatted tax invoice PDF downloads.
- [ ] **TEST 12:** Unauthenticated request to `/admin/*` or `/api/admin/*` → redirected to `/admin/login` or `401 Unauthorized`.
- [ ] **TEST 13:** Altered customer order ID or invalid `?token=` → `403 Access Denied`.
- [ ] **TEST 14:** Duplicate webhook event sent twice → second call returns `deduplicated: true` with no duplicate state change.
- [ ] **TEST 15:** Toggle offline/online on customer tracking page → reconnects and fetches latest order status automatically.
