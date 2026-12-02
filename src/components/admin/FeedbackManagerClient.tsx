"use client";

import { Star } from "lucide-react";
import { useMemo, useState } from "react";
import { formatBusinessTime, getBusinessDateKey } from "@/lib/utils";

export interface FeedbackRow {
  id: string;
  order_id: string;
  food_rating: number;
  service_rating: number;
  overall_rating: number;
  comment: string | null;
  created_at: string;
  orders: {
    order_number: string;
    table_number_snapshot: string;
    customer_phone: string;
    total_paise: number;
    placed_at: string;
  } | null;
}

export function FeedbackManagerClient({
  initialFeedback,
  timezone,
}: {
  initialFeedback: FeedbackRow[];
  timezone: string;
}) {
  const [ratingFilter, setRatingFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");

  const filtered = useMemo(() => {
    return initialFeedback.filter((f) => {
      if (ratingFilter !== "ALL" && f.overall_rating !== Number(ratingFilter)) {
        return false;
      }
      if (dateFilter) {
        if (getBusinessDateKey(f.created_at, timezone) !== dateFilter) {
          return false;
        }
      }
      return true;
    });
  }, [initialFeedback, ratingFilter, dateFilter, timezone]);

  const { count, avgFood, avgService, avgOverall } = useMemo(() => {
    const total = filtered.length;
    if (total === 0) {
      return { count: 0, avgFood: "—", avgService: "—", avgOverall: "—" };
    }
    let foodSum = 0;
    let serviceSum = 0;
    let overallSum = 0;
    for (const row of filtered) {
      foodSum += row.food_rating;
      serviceSum += row.service_rating;
      overallSum += row.overall_rating;
    }
    return {
      count: total,
      avgFood: (foodSum / total).toFixed(2),
      avgService: (serviceSum / total).toFixed(2),
      avgOverall: (overallSum / total).toFixed(2),
    };
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1c1917]">
          Customer Feedback &amp; Ratings
        </h1>
        <p className="text-xs text-[#6b5e54] mt-0.5">
          Reviews submitted by guests after order completion.
        </p>
      </div>

      {/* Averages */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          { label: "Submissions", val: String(count) },
          { label: "Avg Food Rating", val: `${avgFood} / 5` },
          { label: "Avg Service Rating", val: `${avgService} / 5` },
          { label: "Avg Overall Rating", val: `${avgOverall} / 5` },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-2xl border border-[#e8ded1] p-4"
          >
            <p className="text-xs font-semibold text-[#6b5e54]">{card.label}</p>
            <p className="text-2xl font-mono font-bold text-[#1c1917] mt-1">
              {card.val}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-3.5 flex flex-wrap gap-3">
        <select
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Overall Ratings</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={String(n)}>
              {n} Stars
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        />
      </div>

      {/* Feedback List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e8ded1] p-10 text-center text-xs text-[#6b5e54]">
          No customer feedback matches the selected filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((f) => (
            <div
              key={f.id}
              className="bg-white rounded-2xl border border-[#e8ded1] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-sm text-[#1c1917]">
                    {f.orders?.order_number || f.order_id.slice(0, 8)}
                  </span>
                  <span className="text-xs text-[#6b5e54] ml-2">
                    {f.orders?.table_number_snapshot}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#6b5e54]">
                  {formatBusinessTime(f.created_at, timezone)}
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 font-semibold">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  Overall: {f.overall_rating}/5
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#f5efe6] font-medium">
                  Food: {f.food_rating}/5
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#f5efe6] font-medium">
                  Service: {f.service_rating}/5
                </span>
              </div>

              {f.comment ? (
                <p className="text-sm text-[#1c1917] bg-[#fffbf5] p-3 rounded-xl border border-[#f5efe6]">
                  &ldquo;{f.comment}&rdquo;
                </p>
              ) : (
                <p className="text-xs italic text-[#6b5e54]">
                  No written comment provided.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
