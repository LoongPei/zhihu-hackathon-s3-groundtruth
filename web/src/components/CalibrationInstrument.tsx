"use client";

import type { SignalFunnel } from "@/lib/types";
import {
  formatAxisScore,
  VERDICT_META,
  type EvaluatedClaim,
} from "@/lib/verdict";

interface CalibrationInstrumentProps {
  evaluatedClaims: EvaluatedClaim[];
  funnel: SignalFunnel;
  activeClaimId: string | null;
  onSelectClaim: (claimId: string) => void;
  flippedCount: number;
}

// Deterministic noise scatter coordinates on the left side of the optical lens
const NOISE_DOTS = [
  { x: 18, y: 126, r: 2.1, o: 0.35 },
  { x: 29, y: 112, r: 1.6, o: 0.28 },
  { x: 34, y: 142, r: 2.3, o: 0.42 },
  { x: 43, y: 102, r: 1.8, o: 0.25 },
  { x: 48, y: 125, r: 2.6, o: 0.5 },
  { x: 54, y: 151, r: 1.9, o: 0.36 },
  { x: 61, y: 115, r: 2.2, o: 0.45 },
  { x: 65, y: 137, r: 1.7, o: 0.32 },
  { x: 74, y: 106, r: 2.0, o: 0.28 },
  { x: 76, y: 128, r: 2.4, o: 0.52 },
  { x: 72, y: 156, r: 1.8, o: 0.3 },
  { x: 24, y: 152, r: 1.5, o: 0.24 },
  { x: 39, y: 162, r: 2.0, o: 0.3 },
  { x: 58, y: 97, r: 1.6, o: 0.25 },
  { x: 83, y: 118, r: 1.7, o: 0.4 },
  { x: 85, y: 144, r: 1.9, o: 0.38 },
];

const AXIS_X = 114;
const LENS_X = 176;
const NODE_X = 278;
const Y_TOP = 30;
const Y_BOTTOM = 230;
const Y_MID = (Y_TOP + Y_BOTTOM) / 2; // 130

function scoreToY(score: number): number {
  const clamped = Math.max(-1, Math.min(1, score));
  return Y_MID - clamped * (Y_MID - Y_TOP);
}

/** Prevent overlapping claim nodes vertically when two claims share the same verdict score */
function layoutNodes(evaluatedClaims: EvaluatedClaim[]) {
  const raw = evaluatedClaims.map((ev, idx) => ({
    ev,
    idx,
    targetY: scoreToY(ev.axisScore),
    y: scoreToY(ev.axisScore),
  }));

  raw.sort((a, b) => a.targetY - b.targetY);
  const minGap = 28;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].y - raw[i - 1].y < minGap) {
      raw[i].y = raw[i - 1].y + minGap;
    }
  }
  // Keep within SVG bounds
  for (let i = raw.length - 1; i >= 0; i--) {
    if (raw[i].y > Y_BOTTOM + 6) {
      raw[i].y = Y_BOTTOM + 6;
    }
    if (i > 0 && raw[i].y - raw[i - 1].y < minGap) {
      raw[i - 1].y = Math.max(Y_TOP - 4, raw[i].y - minGap);
    }
  }
  return raw;
}

export function CalibrationInstrument({
  evaluatedClaims,
  funnel,
  activeClaimId,
  onSelectClaim,
  flippedCount,
}: CalibrationInstrumentProps) {
  const avgScore =
    evaluatedClaims.length > 0
      ? evaluatedClaims.reduce((s, c) => s + c.axisScore, 0) /
        evaluatedClaims.length
      : 0;

  const avgColor =
    avgScore >= 0.35
      ? "#0D7A5F"
      : avgScore <= -0.35
      ? "#CC2E28"
      : "#B45309";

  const positioned = layoutNodes(evaluatedClaims);

  const ticks = [
    { val: 1.0, label: "+1.0" },
    { val: 0.5, label: "+0.5" },
    { val: 0.0, label: "0.0" },
    { val: -0.5, label: "-0.5" },
    { val: -1.0, label: "-1.0" },
  ];

  return (
    <div className="flex h-full flex-col justify-between border border-[#DAD6CB] bg-[#FDFCF9]">
      {/* Instrument Top Telemetry */}
      <div className="flex items-start justify-between border-b border-[#DAD6CB] px-4 py-3">
        <div>
          <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7B8291]">
            CALIBRATION INDEX · 信号校准系数
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className="font-mono-tech text-3xl font-bold tracking-tight transition-colors duration-300"
              style={{ color: avgColor }}
            >
              {formatAxisScore(avgScore)}
            </span>
            <span className="font-mono-tech text-[11px] text-[#7B8291]">
              / RANGE [-1.00, +1.00]
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono-tech text-[10px] tracking-[0.1em] text-[#7B8291]">
            DELTA
          </div>
          <div
            className={`mt-1 font-mono-tech text-xs font-semibold ${
              flippedCount > 0 ? "text-[#0052D9]" : "text-[#4A5160]"
            }`}
          >
            {flippedCount > 0 ? `${flippedCount} 项条件反转` : "基准态"}
          </div>
        </div>
      </div>

      {/* Live SVG Optical Calibration Diagram (Cover-V2 DNA) */}
      <div className="relative px-2 py-2">
        <svg
          viewBox="0 0 364 256"
          className="h-auto w-full select-none"
          role="img"
          aria-label="GroundTruth 光学信号校准标尺"
        >
          {/* Subtle horizontal guide lines */}
          {ticks.map((t) => {
            const y = scoreToY(t.val);
            return (
              <g key={t.label}>
                <line
                  x1={AXIS_X}
                  y1={y}
                  x2={352}
                  y2={y}
                  stroke={t.val === 0 ? "#BDB8AA" : "#E8E5DC"}
                  strokeWidth={t.val === 0 ? "1" : "0.75"}
                  strokeDasharray={t.val === 0 ? "none" : "2 3"}
                />
                <line
                  x1={AXIS_X - 4}
                  y1={y}
                  x2={AXIS_X + 4}
                  y2={y}
                  stroke="#0052D9"
                  strokeWidth="1.2"
                />
                <text
                  x={AXIS_X - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  className="font-mono-tech fill-[#4A5160] text-[9.5px]"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Vertical Cobalt Calibration Axis */}
          <line
            x1={AXIS_X}
            y1={Y_TOP - 12}
            x2={AXIS_X}
            y2={Y_BOTTOM + 12}
            stroke="#0052D9"
            strokeWidth="1.25"
          />
          <polygon
            points={`${AXIS_X},${Y_TOP - 18} ${AXIS_X - 3.5},${Y_TOP - 11} ${AXIS_X + 3.5},${Y_TOP - 11}`}
            fill="#0052D9"
          />

          {/* Left Noise Cloud */}
          {NOISE_DOTS.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.r}
              fill="#4A5160"
              opacity={d.o}
            />
          ))}
          <text
            x={50}
            y={184}
            textAnchor="middle"
            className="font-mono-tech fill-[#7B8291] text-[8.5px]"
          >
            原始召回 {funnel.totalScanned}
          </text>
          <text
            x={50}
            y={196}
            textAnchor="middle"
            className="font-mono-tech fill-[#7B8291] text-[8.5px]"
          >
            滤噪 -{funnel.filteredNoise}
          </text>

          {/* Convergence Cone into Optical Lens */}
          <line
            x1={AXIS_X}
            y1={Y_MID}
            x2={LENS_X}
            y2={Y_MID - 24}
            stroke="#9AA0AE"
            strokeWidth="0.8"
          />
          <line
            x1={AXIS_X}
            y1={Y_MID}
            x2={LENS_X}
            y2={Y_MID + 24}
            stroke="#9AA0AE"
            strokeWidth="0.8"
          />

          {/* Center Optical Calibration Reticle Lens */}
          <g transform={`translate(${LENS_X}, ${Y_MID})`}>
            <line x1="0" y1="-44" x2="0" y2="44" stroke="#0052D9" strokeWidth="0.7" opacity="0.55" />
            <line x1="-28" y1="0" x2="28" y2="0" stroke="#0052D9" strokeWidth="0.7" opacity="0.55" />
            <circle r="24" fill="#FDFCF9" fillOpacity="0.7" stroke="#0052D9" strokeWidth="1" opacity="0.8" />
            <circle r="14" fill="none" stroke="#111318" strokeWidth="0.85" opacity="0.6" />
            <circle r="5" fill="none" stroke="#0052D9" strokeWidth="1" />
            {/* Corner micro crosshairs */}
            <path d="M-21 -30 h6 M-18 -33 v6 M15 -30 h6 M18 -33 v6 M-21 30 h6 M-18 27 v6 M15 30 h6 M18 27 v6" stroke="#7B8291" strokeWidth="0.8" />
          </g>

          {/* Animated Rays & Live Claim Signal Nodes */}
          {positioned.map(({ ev, idx, y }) => {
            const meta = VERDICT_META[ev.effectiveVerdict];
            const isActive = activeClaimId === ev.claim.id;
            return (
              <g
                key={ev.claim.id}
                onClick={() => onSelectClaim(ev.claim.id)}
                className="cursor-pointer"
              >
                {/* Ray from lens to node */}
                <line
                  x1={LENS_X + 18}
                  y1={Y_MID}
                  x2={NODE_X}
                  y2={y}
                  stroke={meta.hex}
                  strokeWidth={isActive ? "1.8" : "1.1"}
                  strokeOpacity={isActive ? "0.95" : "0.62"}
                  className="calibration-ray"
                />
                {/* Active outer ring */}
                {isActive && (
                  <circle
                    cx={NODE_X}
                    cy={y}
                    r="10"
                    fill="none"
                    stroke={meta.hex}
                    strokeWidth="1"
                    strokeDasharray="2 2"
                    className="calibration-node"
                  />
                )}
                {/* Signal Node */}
                <circle
                  cx={NODE_X}
                  cy={y}
                  r={ev.flipped ? "6.2" : "5.2"}
                  fill={ev.effectiveVerdict === "insufficient" ? "#FDFCF9" : meta.hex}
                  stroke={meta.hex}
                  strokeWidth="1.6"
                  className="calibration-node"
                />
                {/* Label: C1 · 状态 */}
                <text
                  x={NODE_X + 12}
                  y={y - 1.5}
                  className="font-mono-tech text-[10px] font-bold"
                  fill={isActive ? "#111318" : meta.hex}
                >
                  C{idx + 1} · {meta.short}
                </text>
                <text
                  x={NODE_X + 12}
                  y={y + 9.5}
                  className="font-mono-tech fill-[#7B8291] text-[8.5px]"
                >
                  {formatAxisScore(ev.axisScore)}
                  {ev.flipped ? " ⇄ 反转" : ""}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Three Pillars (directly mirroring cover-v2 right-side labels) */}
      <div className="grid grid-cols-3 divide-x divide-[#DAD6CB] border-t border-[#DAD6CB] bg-[#F6F5F0]/70 text-center">
        <div className="px-2 py-2.5">
          <div className="font-mono-tech text-[10px] font-semibold text-[#0052D9]">
            信号对齐
          </div>
          <div className="mt-0.5 font-mono-tech text-[11px] font-semibold text-[#111318]">
            {funnel.retainedEvidence} 条实证
          </div>
        </div>
        <div className="px-2 py-2.5">
          <div className="font-mono-tech text-[10px] font-semibold text-[#111318]">
            可追溯
          </div>
          <div className="mt-0.5 font-mono-tech text-[11px] font-semibold text-[#111318]">
            {funnel.hiddenGemsFound} 条遗珠
          </div>
        </div>
        <div className="px-2 py-2.5">
          <div className="font-mono-tech text-[10px] font-semibold text-[#0D7A5F]">
            可验证
          </div>
          <div className="mt-0.5 font-mono-tech text-[11px] font-semibold text-[#111318]">
            100% 原文
          </div>
        </div>
      </div>
    </div>
  );
}
