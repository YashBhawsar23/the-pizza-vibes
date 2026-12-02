"use client";

import { Lock, Mail, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PizzaVibesBrand } from "@/components/shared/badges";
import { createClient } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      // Verify user has an active admin_users record via a protected admin endpoint
      const checkRes = await fetch("/api/admin/settings");
      if (!checkRes.ok) {
        await supabase.auth.signOut();
        setError(
          "Your account is authenticated but not registered as an active restaurant admin in admin_users."
        );
        return;
      }

      router.push("/admin/dashboard");
      router.refresh();
    } catch {
      setError(
        "Unable to sign in. Verify Supabase environment variables are configured."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1c1917] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-7 space-y-6">
        <div className="flex items-center justify-between">
          <PizzaVibesBrand subtitle="Owner & Admin Console" />
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
            <ShieldCheck className="h-3.5 w-3.5" /> Admin Only
          </span>
        </div>

        <div>
          <h1 className="text-xl font-bold text-[#1c1917]">
            Sign in to Manage The Pizza Vibes
          </h1>
          <p className="text-xs text-[#6b5e54] mt-1">
            Secure access via Supabase Auth. No public registration is enabled.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#1c1917] mb-1.5">
              Admin Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-[#6b5e54] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@thepizzavibes.in"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#e8ded1] text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/30 focus:border-[#d9431a]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1c1917] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-[#6b5e54] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#e8ded1] text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/30 focus:border-[#d9431a]"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#d9431a] hover:bg-[#b83612] disabled:bg-stone-300 text-white font-bold py-3 rounded-xl shadow-sm transition text-sm"
          >
            {loading ? "Signing in..." : "Sign In to Dashboard"}
          </button>
        </form>
      </div>
    </div>
  );
}
