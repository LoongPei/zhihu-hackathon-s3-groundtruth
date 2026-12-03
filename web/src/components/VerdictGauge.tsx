"use client";

import type { VerdictType } from "@/lib/types";
import { summarizeOverall, type EvaluatedClaim } from "@/lib/verdict";

interface VerdictGaugeProps {
  evaluatedClaims: EvaluatedClaim[];
  flippedCount: number;
  baseOverallVerdict?: VerdictType;
  compact?: boolean;
}

export function VerdictGauge({
  evaluatedClaims,
  flippedCount,
  baseOverallVerdict,
  compact = false,
}: VerdictGaugeProps) {
  const overall = summarizeOverall(evaluatedClaims, baseOverallVerdict);
  const clampedPct = Math.max(6, Math.min(94, overall.percent));

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {/* Big Human Headline + Counts */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${
              compact ? "px-3 py-1 text-xs" : "px-3.5 py-1.5 text-sm"
            } ${overall.pillClass}`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: overall.toneHex }}
            />
            {overall.headline}
          </span>
          {flippedCount > 0 && (
            <span className="rounded-full bg-[#0066FF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0066FF]">
              已随你的条件调整
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs font-medium text-[#6E6E73]">
          {overall.counts.supported > 0 && (
            <span className="text-[#15803D]">
              成立 {overall.counts.supported}
            </span>
          )}
          {overall.counts.conditional > 0 && (
            <span className="text-[#B45309]">
              看条件 {overall.counts.conditional}
            </span>
          )}
          {overall.counts.debunked > 0 && (
            <span className="text-[#BE123C]">
              不符 {overall.counts.debunked}
            </span>
          )}
          {overall.counts.outdated > 0 && (
            <span className="text-[#475569]">
              过时 {overall.counts.outdated}
            </span>
          )}
          {overall.counts.insufficient > 0 && (
            <span className="text-[#0052CC]">
              待实测 {overall.counts.insufficient}
            </span>
          )}
        </div>
      </div>

      {/* Smooth Apple-style Spectrum Meter */}
      <div className="space-y-1.5">
        <div className="relative flex h-3 items-center">
          <div
            className="h-2 w-full rounded-full"
            style={{
              background:
                "linear-gradient(90deg, #F43F5E 0%, #F59E0B 50%, #22C55E 100%)",
              opacity: 0.85,
            }}
          />
          <div
            className="apple-gauge-needle absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${clampedPct}%` }}
          >
            <div
              className="h-5 w-5 rounded-full border-[3px] border-white shadow-[0_2px_8px_rgba(0,0,0,0.22)] transition-colors duration-300"
              style={{ backgroundColor: overall.toneHex }}
            />
          </div>
        </div>
        <div className="flex justify-between text-[11px] text-[#86868B]">
          <span>多处不符</span>
          <span>要看条件</span>
          <span>基本成立</span>
        </div>
      </div>
    </div>
  );
}
