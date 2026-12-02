import type { SupabaseClient } from "@supabase/supabase-js";

interface Bucket {
  timestamps: number[];
  lastSeen: number;
}

const MAX_MEMORY_BUCKETS = 5000;
const store = new Map<string, Bucket>();

function pruneMemoryStore(now: number, windowMs: number) {
  if (store.size < MAX_MEMORY_BUCKETS) return;
  for (const [k, b] of store.entries()) {
    if (now - b.lastSeen > windowMs) {
      store.delete(k);
    }
  }
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  pruneMemoryStore(now, windowMs);

  const cutoff = now - windowMs;
  const existing = store.get(key) ?? { timestamps: [], lastSeen: now };
  const recent = existing.timestamps.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    store.set(key, { timestamps: recent, lastSeen: now });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  store.set(key, { timestamps: recent, lastSeen: now });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Distributed PostgreSQL-backed rate limiter via check_api_rate_limit RPC.
 * Falls back gracefully to bounded in-memory sliding window if RPC is absent.
 */
export async function checkDistributedRateLimit(
  supabase: SupabaseClient | null,
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  if (supabase) {
    try {
      const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
      const { data, error } = await supabase.rpc("check_api_rate_limit", {
        p_key: key,
        p_max: maxRequests,
        p_window_seconds: windowSeconds,
      });

      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0] as {
          allowed: boolean;
          remaining: number;
          retry_after_seconds: number;
        };
        return {
          allowed: row.allowed,
          remaining: row.remaining,
          retryAfterSeconds: row.retry_after_seconds,
        };
      }
    } catch {
      // Fall back to in-memory limiter on transient RPC unavailability
    }
  }
  return checkRateLimit(key, maxRequests, windowMs);
}

export function getClientIp(request: Request): string {
  // Prefer platform-set headers over spoofable generic client headers
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  if (vercelIp) {
    return vercelIp.split(",")[0]?.trim() || "unknown";
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    return parts[parts.length - 1] || "unknown";
  }
  return "unknown";
}
