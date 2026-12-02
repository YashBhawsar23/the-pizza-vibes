import { ArrowRight, QrCode, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { PizzaVibesBrand } from "@/components/shared/badges";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#fffbf5] flex flex-col">
      <header className="border-b border-[#e8ded1] bg-white/80 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
          <PizzaVibesBrand subtitle="Wood-Fired Pizzas & Café" />
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2 rounded-xl bg-[#1c1917] text-white hover:bg-[#292524] transition"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#f59e0b]" />
            Owner Portal
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto px-5 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        <div className="space-y-6">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fff4ef] border border-[#f8d3c5] text-[#d9431a] text-xs font-bold">
            <Sparkles className="h-3.5 w-3.5" /> QR Table Ordering &amp; Live Tracking
          </span>

          <h1
            className="text-4xl sm:text-5xl font-bold text-[#1c1917] leading-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Scan at your table. Order in seconds.
          </h1>

          <p className="text-base text-[#6b5e54] leading-relaxed">
            Welcome to <strong>The Pizza Vibes</strong>. Scan the unique QR
            code on your table to browse our menu, customize your pizza crust
            &amp; toppings, pay via UPI or at the counter, and watch your order
            move from our oven to your table in real time.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/menu/TBL01-PV8K3M9X4R"
              className="inline-flex items-center gap-2 bg-[#d9431a] hover:bg-[#b83612] text-white font-bold px-5 py-3 rounded-2xl shadow-md transition text-sm"
            >
              <span>Preview Sample Table 01 Menu</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-2 bg-white hover:bg-[#f5efe6] border border-[#e8ded1] text-[#1c1917] font-bold px-5 py-3 rounded-2xl transition text-sm"
            >
              <span>Restaurant Owner Login</span>
            </Link>
          </div>
        </div>

        <div className="bg-[#1c1917] text-white rounded-3xl p-7 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#d9431a] flex items-center justify-center">
              <QrCode className="h-6 w-6 text-white" />
            </div>
            <div>
              <h2 className="font-bold text-lg">How Dine-In Ordering Works</h2>
              <p className="text-xs text-stone-300">
                No app download, no password, no OTP required
              </p>
            </div>
          </div>

          <ol className="space-y-3.5 text-sm">
            <li className="flex items-start gap-3 bg-white/5 rounded-2xl p-3.5">
              <span className="h-6 w-6 rounded-full bg-[#f59e0b] text-[#1c1917] font-bold text-xs flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <p className="font-semibold">Scan your table&apos;s QR code</p>
                <p className="text-xs text-stone-300 mt-0.5">
                  Your table is detected automatically so multiple guests can
                  order independently.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 bg-white/5 rounded-2xl p-3.5">
              <span className="h-6 w-6 rounded-full bg-[#f59e0b] text-[#1c1917] font-bold text-xs flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <p className="font-semibold">Customize &amp; place your order</p>
                <p className="text-xs text-stone-300 mt-0.5">
                  Choose sizes, crusts, and toppings, enter your WhatsApp
                  number, and pay via UPI or at the counter.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 bg-white/5 rounded-2xl p-3.5">
              <span className="h-6 w-6 rounded-full bg-[#f59e0b] text-[#1c1917] font-bold text-xs flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <p className="font-semibold">Track live &amp; get your PDF bill</p>
                <p className="text-xs text-stone-300 mt-0.5">
                  Watch real-time kitchen status updates and download or share
                  your GST invoice on WhatsApp.
                </p>
              </div>
            </li>
          </ol>

          <div className="flex items-center gap-2 text-xs text-stone-400 pt-1">
            <Smartphone className="h-4 w-4 text-[#f59e0b]" />
            <span>Demo sample menu link uses seed data if loaded in Supabase.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
