"use client";

import { ArrowLeft, CheckCircle2, ExternalLink, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PizzaVibesBrand } from "@/components/shared/badges";
import { cn } from "@/lib/utils";
import type { CustomerFeedbackRecord, OrderWithDetails } from "@/types/database";

interface Props {
  order: OrderWithDetails;
  accessToken: string;
  googleReviewUrl: string;
  restaurantName: string;
}

function StarRatingInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-semibold text-[#1c1917]">
        {label}
      </label>
      <div className="flex items-center gap-2">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            disabled={disabled}
            onClick={() => onChange(star)}
            className="p-1 rounded-lg transition hover:scale-110 disabled:cursor-default"
            aria-label={`${label}: ${star} stars`}
          >
            <Star
              className={cn(
                "h-7 w-7 transition",
                star <= value
                  ? "fill-amber-400 text-amber-500"
                  : "text-stone-300"
              )}
            />
          </button>
        ))}
        <span className="text-xs font-mono text-[#6b5e54] ml-1">
          {value}/5
        </span>
      </div>
    </div>
  );
}

export function FeedbackClient({
  order,
  accessToken,
  googleReviewUrl,
  restaurantName,
}: Props) {
  const [submitted, setSubmitted] = useState<CustomerFeedbackRecord | null>(
    order.feedback
  );
  const [foodRating, setFoodRating] = useState(order.feedback?.food_rating ?? 5);
  const [serviceRating, setServiceRating] = useState(
    order.feedback?.service_rating ?? 5
  );
  const [overallRating, setOverallRating] = useState(
    order.feedback?.overall_rating ?? 5
  );
  const [comment, setComment] = useState(order.feedback?.comment ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = order.order_status === "COMPLETED" && !submitted;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken,
          foodRating,
          serviceRating,
          overallRating,
          comment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit feedback.");
        return;
      }
      setSubmitted(data.feedback);
    } catch {
      setError("Network error while saving feedback.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-16">
      <header className="bg-white border-b border-[#e8ded1]">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center justify-between">
          <PizzaVibesBrand subtitle={restaurantName} />
          <Link
            href={`/order/${order.id}/tracking?token=${encodeURIComponent(accessToken)}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1c1917] hover:text-[#d9431a]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Tracking
          </Link>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">
        <div className="bg-white rounded-3xl border border-[#e8ded1] p-6 shadow-2xs space-y-5">
          <div>
            <p className="text-xs font-mono text-[#6b5e54]">
              Order {order.order_number} • {order.table_number_snapshot}
            </p>
            <h1
              className="text-2xl font-bold text-[#1c1917] mt-1"
              style={{ fontFamily: "var(--font-display)" }}
            >
              How was your meal?
            </h1>
          </div>

          {order.order_status !== "COMPLETED" ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Feedback opens as soon as your order reaches{" "}
              <strong>Completed</strong> status.
            </div>
          ) : submitted ? (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-emerald-950">
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                <span>Thank you for your feedback!</span>
              </div>
              <p className="text-xs text-emerald-800">
                Food: {submitted.food_rating}/5 • Service:{" "}
                {submitted.service_rating}/5 • Overall:{" "}
                {submitted.overall_rating}/5
              </p>
              {submitted.comment && (
                <p className="text-xs italic text-emerald-900 pt-1">
                  &ldquo;{submitted.comment}&rdquo;
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <StarRatingInput
                label="Food Quality"
                value={foodRating}
                onChange={setFoodRating}
              />
              <StarRatingInput
                label="Service"
                value={serviceRating}
                onChange={setServiceRating}
              />
              <StarRatingInput
                label="Overall Experience"
                value={overallRating}
                onChange={setOverallRating}
              />

              <div>
                <label className="block text-sm font-semibold text-[#1c1917] mb-1.5">
                  Written Feedback (Optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Tell us what you loved or how we can improve..."
                  className="w-full rounded-2xl border border-[#e8ded1] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/25 focus:border-[#d9431a]"
                />
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#d9431a] hover:bg-[#b83612] disabled:bg-stone-300 text-white font-bold py-3 px-4 rounded-2xl transition"
              >
                {submitting ? "Submitting..." : "Submit Feedback"}
              </button>
            </form>
          )}
        </div>

        {/* Unconditional Google Review CTA (never gated by rating) */}
        <div className="bg-[#1c1917] text-white rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <p className="font-bold text-base">
              Enjoyed your experience? Leave us a Google Review.
            </p>
            <p className="text-xs text-stone-300 mt-1">
              Your review helps local pizza lovers discover {restaurantName}.
            </p>
          </div>
          <a
            href={googleReviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-[#f59e0b] hover:bg-[#d97706] text-[#1c1917] font-bold text-xs px-4 py-2.5 rounded-xl shrink-0 transition"
          >
            <span>Leave Google Review</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </main>
    </div>
  );
}
