# The Pizza Vibes — QR-Based Restaurant Ordering & Management System

A production-ready dine-in QR ordering platform and restaurant owner dashboard built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL, Auth, Realtime, Storage)**, **Razorpay UPI / Sandbox Mode**, **QR Code Generation**, and **PDF Invoice Generation**.

## Key Features

- **Customer Dine-In Panel (`/menu/[tableCode]`, `/order/[orderId]/*`):**
  - Automatic table identification via unguessable QR tokens.
  - Searchable, category-navigable menu with Veg/Non-Veg badges, Bestseller/New tags, out-of-stock enforcement, and dynamic size/crust/add-on customization.
  - Persistent table-scoped cart with server-side price recalculation and stock verification.
  - Frictionless checkout using Indian WhatsApp/mobile number (no customer account or OTP required).
  - Dual payment methods: **Pay Online (UPI via Razorpay / Sandbox HMAC Mode)** and **Pay at Counter**.
  - **Live Order Tracking** powered by Supabase Realtime with automatic offline/reconnect recovery.
  - **Digital GST Tax Invoice** with direct PDF download, print layout, and WhatsApp share link.
  - Post-completion **Customer Feedback** (Food, Service, Overall ratings + comments) and unconditional **Google Review** CTA.

- **Owner / Admin Dashboard (`/admin/*`):**
  - Protected by Supabase Auth (`admin_users` role verification, no public registration).
  - Real-time KPI Dashboard (Sales, Orders, Status counts, Pending payments, AOV, Avg prep time, Sales trend graph).
  - **Live Order Management Board** (`PLACED → PREPARING → READY → COMPLETED` & `CANCELLED`), oldest-first ordering, audio/visual new order alerts, one-click status & counter payment collection.
  - Full **Menu & Category CRUD** with image upload to Supabase Storage and historical order price snapshots.
  - **Tables, Multi-Order Sessions & QR Codes** (PNG/SVG download, printable tent cards, token regeneration, safe session closing).
  - **Payments, Audit Trails, Sales Analytics (Daily/Weekly/Monthly/Custom + CSV Export), Feedback & Settings**.

## Setup & Deployment

See [SETUP_AND_DEPLOYMENT.md](./SETUP_AND_DEPLOYMENT.md) for complete local setup, Supabase migrations, admin user provisioning, Razorpay UPI configuration, WhatsApp sharing notes, QR generation, Vercel deployment, and testing instructions.
