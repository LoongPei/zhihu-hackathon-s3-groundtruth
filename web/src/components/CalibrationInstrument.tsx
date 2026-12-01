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

const NOISE_DOTS = [
  { x: 18, y: 120, r: 2.1, o: 0.32 },
  { x: 30, y: 106, r: 1.6, o: 0.25 },
  { x: 35, y: 136, r: 2.3, o: 0.38 },
  { x: 44, y: 98, r: 1.8, o: 0.24 },
  { x: 49, y: 120, r: 2.5, o: 0.45 },
  { x: 55, y: 144, r: 1.9, o: 0.32 },
  { x: 62, y: 110, r: 2.2, o: 0.4 },
  { x: 67, y: 131, r: 1.7, o: 0.3 },
  { x: 75, y: 102, r: 1.9, o: 0.26 },
  { x: 77, y: 123, r: 2.3, o: 0.48 },
  { x: 72, y: 150, r: 1.8, o: 0.28 },
  { x: 26, y: 146, r: 1.5, o: 0.22 },
  { x: 41, y: 154, r: 1.9, o: 0.26 },
  { x: 58, y: 92, r: 1.6, o: 0.22 },
];

const AXIS_X = 112;
const LENS_X = 172;
const NODE_X = 272;
const Y_TOP = 26;
const Y_BOTTOM = 214;
const Y_MID = (Y_TOP + Y_BOTTOM) / 2;

function scoreToY(score: number): number {
  const clamped = Math.max(-1, Math.min(1, score));
  return Y_MID - clamped * (Y_MID - Y_TOP);
}

function layoutNodes(evaluatedClaims: EvaluatedClaim[]) {
  const raw = evaluatedClaims.map((ev, idx) => ({
    ev,
    idx,
    targetY: scoreToY(ev.axisScore),
    y: scoreToY(ev.axisScore),
  }));

  raw.sort((a, b) => a.targetY - b.targetY);
  const minGap = 30;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].y - raw[i - 1].y < minGap) {
      raw[i].y = raw[i - 1].y + minGap;
    }
  }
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
      {/* Header Readout */}
      <div className="flex items-center justify-between border-b border-[#EAE7DE] px-4 py-3">
        <div className="flex items-baseline gap-2.5">
          <span
            className="font-mono-tech text-2xl font-bold tracking-tight transition-colors duration-300"
            style={{ color: avgColor }}
          >
            {formatAxisScore(avgScore)}
          </span>
          <span className="text-xs text-[#7B8291]">
            实测匹配度
          </span>
        </div>
        <span
          className={`px-2 py-0.5 text-[11px] font-semibold transition ${
            flippedCount > 0
              ? "bg-[#0052D9] text-white"
              : "bg-[#F6F5F0] text-[#4A5160]"
          }`}
        >
          {flippedCount > 0 ? `${flippedCount} 条已反转` : "点圆点切换条目"}
        </span>
      </div>

      {/* Interactive SVG Calibration Scale */}
      <div className="px-2 py-1.5">
        <svg
          viewBox="0 0 360 240"
          className="h-auto w-full select-none"
          role="img"
          aria-label="实测匹配度交互标尺"
        >
          {ticks.map((t) => {
            const y = scoreToY(t.val);
            return (
              <g key={t.label}>
                <line
                  x1={AXIS_X}
                  y1={y}
                  x2={348}
                  y2={y}
                  stroke={t.val === 0 ? "#BDB8AA" : "#EAE7DE"}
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
                  className="font-mono-tech fill-[#7B8291] text-[9.5px]"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          <line
            x1={AXIS_X}
            y1={Y_TOP - 10}
            x2={AXIS_X}
            y2={Y_BOTTOM + 10}
            stroke="#0052D9"
            strokeWidth="1.25"
          />
          <polygon
            points={`${AXIS_X},${Y_TOP - 16} ${AXIS_X - 3.5},${Y_TOP - 9} ${AXIS_X + 3.5},${Y_TOP - 9}`}
            fill="#0052D9"
          />

          {/* Zone Hint Labels */}
          <text
            x={AXIS_X + 8}
            y={Y_TOP - 4}
            className="fill-[#0D7A5F] text-[8.5px] font-medium"
          >
            成立
          </text>
          <text
            x={AXIS_X + 8}
            y={Y_BOTTOM + 12}
            className="fill-[#CC2E28] text-[8.5px] font-medium"
          >
            不符
          </text>

          {/* Left Scatter */}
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
            x={48}
            y={178}
            textAnchor="middle"
            className="font-mono-tech fill-[#7B8291] text-[8.5px]"
          >
            搜 {funnel.totalScanned} · 筛 -{funnel.filteredNoise}
          </text>

          {/* Convergence Cone */}
          <line
            x1={AXIS_X}
            y1={Y_MID}
            x2={LENS_X}
            y2={Y_MID - 22}
            stroke="#9AA0AE"
            strokeWidth="0.8"
          />
          <line
            x1={AXIS_X}
            y1={Y_MID}
            x2={LENS_X}
            y2={Y_MID + 22}
            stroke="#9AA0AE"
            strokeWidth="0.8"
          />

          {/* Center Lens */}
          <g transform={`translate(${LENS_X}, ${Y_MID})`}>
            <line x1="0" y1="-40" x2="0" y2="40" stroke="#0052D9" strokeWidth="0.7" opacity="0.5" />
            <line x1="-26" y1="0" x2="26" y2="0" stroke="#0052D9" strokeWidth="0.7" opacity="0.5" />
            <circle r="22" fill="#FDFCF9" fillOpacity="0.75" stroke="#0052D9" strokeWidth="1" opacity="0.85" />
            <circle r="13" fill="none" stroke="#111318" strokeWidth="0.85" opacity="0.6" />
            <circle r="4.5" fill="none" stroke="#0052D9" strokeWidth="1" />
          </g>

          {/* Interactive Claim Nodes */}
          {positioned.map(({ ev, idx, y }) => {
            const meta = VERDICT_META[ev.effectiveVerdict];
            const isActive = activeClaimId === ev.claim.id;
            return (
              <g
                key={ev.claim.id}
                onClick={() => onSelectClaim(ev.claim.id)}
                className="cursor-pointer"
              >
                <line
                  x1={LENS_X + 16}
                  y1={Y_MID}
                  x2={NODE_X}
                  y2={y}
                  stroke={meta.hex}
                  strokeWidth={isActive ? "2" : "1.1"}
                  strokeOpacity={isActive ? "0.95" : "0.55"}
                  className="calibration-ray"
                />
                {isActive && (
                  <circle
                    cx={NODE_X}
                    cy={y}
                    r="10.5"
                    fill={meta.bgHex}
                    stroke={meta.hex}
                    strokeWidth="1.2"
                    className="calibration-node"
                  />
                )}
                <circle
                  cx={NODE_X}
                  cy={y}
                  r={isActive ? "6" : "5"}
                  fill={ev.effectiveVerdict === "insufficient" ? "#FDFCF9" : meta.hex}
                  stroke={meta.hex}
                  strokeWidth="1.6"
                  className="calibration-node"
                />
                <text
                  x={NODE_X + 14}
                  y={y - 1}
                  className="font-mono-tech text-[10.5px] font-bold"
                  fill={isActive ? "#111318" : meta.hex}
                >
                  #{idx + 1} {meta.short}
                </text>
                <text
                  x={NODE_X + 14}
                  y={y + 10}
                  className="font-mono-tech fill-[#7B8291] text-[8.5px]"
                >
                  {formatAxisScore(ev.axisScore)}
                  {ev.flipped ? " ⇄" : ""}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Minimal Bottom Metrics */}
      <div className="flex items-center justify-around border-t border-[#EAE7DE] bg-[#F6F5F0]/60 px-3 py-2 text-[11px] text-[#4A5160]">
        <span>
          有效来源 <strong className="font-mono-tech text-[#0052D9]">{funnel.retainedEvidence}</strong>
        </span>
        <span className="h-3 w-px bg-[#DAD6CB]" />
        <span>
          低赞好答 <strong className="font-mono-tech text-[#111318]">{funnel.hiddenGemsFound}</strong>
        </span>
        <span className="h-3 w-px bg-[#DAD6CB]" />
        <span className="text-[#0D7A5F] font-medium">100% 原文直链</span>
      </div>
    </div>
  );
}
