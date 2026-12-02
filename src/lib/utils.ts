import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format integer paise into Indian Rupees string (e.g. 24900 -> "₹249.00" or "₹249").
 */
export function formatINR(paise: number, showDecimals = true): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

/**
 * Format UTC ISO timestamp into business timezone (default Asia/Kolkata).
 */
export function formatBusinessTime(
  isoString: string | Date | null | undefined,
  timezone = "Asia/Kolkata",
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }
): string {
  if (!isoString) return "—";
  const date = typeof isoString === "string" ? new Date(isoString) : isoString;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone,
    ...options,
  }).format(date);
}

/**
 * Format UTC ISO timestamp into YYYY-MM-DD in business timezone.
 */
export function getBusinessDateKey(
  isoString: string | Date,
  timezone = "Asia/Kolkata"
): string {
  const date = typeof isoString === "string" ? new Date(isoString) : isoString;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Compute UTC ISO start/end boundaries for YYYY-MM-DD dates in business timezone.
 * Includes a safe +/- 14h buffer if non-IST timezone is used, or exact IST (+05:30) bounds.
 */
export function getBusinessUtcBounds(
  startDate: string,
  endDate: string,
  timezone = "Asia/Kolkata"
): { startIso: string; endIso: string } {
  if (timezone === "Asia/Kolkata") {
    const startUtc = new Date(`${startDate}T00:00:00.000+05:30`);
    const endUtc = new Date(`${endDate}T23:59:59.999+05:30`);
    return {
      startIso: startUtc.toISOString(),
      endIso: endUtc.toISOString(),
    };
  }
  // Safe superset window for arbitrary timezones (exact filtering happens in caller)
  const startUtc = new Date(new Date(`${startDate}T00:00:00.000Z`).getTime() - 14 * 3600_000);
  const endUtc = new Date(new Date(`${endDate}T23:59:59.999Z`).getTime() + 14 * 3600_000);
  return {
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
  };
}

/**
 * Compute current HH:MM string and YYYY-MM-DD in business timezone.
 */
export function getBusinessNowParts(timezone = "Asia/Kolkata"): {
  hhmm: string;
  dateKey: string;
} {
  const now = new Date();
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);

  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return { hhmm: timeParts, dateKey: dateParts };
}

/**
 * Check if current time in business timezone falls within [openingTime, closingTime].
 * Supports overnight hours (e.g., 11:00 to 01:00).
 */
export function isWithinBusinessHours(
  openingTime: string,
  closingTime: string,
  timezone = "Asia/Kolkata",
  nowHHMM?: string
): boolean {
  const current = nowHHMM ?? getBusinessNowParts(timezone).hhmm;
  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const openMin = toMinutes(openingTime);
  const closeMin = toMinutes(closingTime);
  const curMin = toMinutes(current);

  if (openMin === closeMin) return true;
  if (closeMin > openMin) {
    return curMin >= openMin && curMin <= closeMin;
  }
  // Overnight window (e.g. 11:00 -> 01:00)
  return curMin >= openMin || curMin <= closeMin;
}

/**
 * Compute GST breakdown from subtotal in integer paise.
 * Supports both tax-exclusive (GST added on top) and tax-inclusive pricing.
 */
export function calculateTaxBreakdown(
  subtotalPaise: number,
  discountPaise: number,
  gstPercentage: number,
  taxInclusive: boolean
): {
  taxableAmountPaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
} {
  const netAfterDiscount = Math.max(0, subtotalPaise - discountPaise);
  if (gstPercentage <= 0 || netAfterDiscount === 0) {
    return {
      taxableAmountPaise: netAfterDiscount,
      taxPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      totalPaise: netAfterDiscount,
    };
  }

  let taxPaise = 0;
  let totalPaise = netAfterDiscount;
  let taxableAmountPaise = netAfterDiscount;

  if (taxInclusive) {
    taxableAmountPaise = Math.round(
      (netAfterDiscount * 100) / (100 + gstPercentage)
    );
    taxPaise = netAfterDiscount - taxableAmountPaise;
    totalPaise = netAfterDiscount;
  } else {
    taxPaise = Math.round((netAfterDiscount * gstPercentage) / 100);
    totalPaise = netAfterDiscount + taxPaise;
    taxableAmountPaise = netAfterDiscount;
  }

  const cgstPaise = Math.floor(taxPaise / 2);
  const sgstPaise = taxPaise - cgstPaise;

  return {
    taxableAmountPaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    totalPaise,
  };
}

/**
 * Normalize an Indian mobile number into E.164 "+91XXXXXXXXXX" format.
 */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  return null;
}

/**
 * Slugify text safely for menu categories & products.
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

/**
 * Format elapsed minutes since an ISO timestamp.
 */
export function getElapsedMinutes(isoString: string | null | undefined): number {
  if (!isoString) return 0;
  const diffMs = Date.now() - new Date(isoString).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
}

/**
 * Safely parse JSON response from fetch without crashing on HTML 502/504 errors.
 */
export async function safeParseJson<T = Record<string, unknown>>(
  res: Response
): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
