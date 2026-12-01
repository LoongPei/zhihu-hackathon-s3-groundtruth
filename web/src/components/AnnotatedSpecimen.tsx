"use client";

import { VERDICT_META, type EvaluatedClaim } from "@/lib/verdict";

interface AnnotatedSpecimenProps {
  inputRaw: string;
  evaluatedClaims: EvaluatedClaim[];
  activeClaimId: string | null;
  onSelectClaim: (claimId: string) => void;
}

interface Segment {
  text: string;
  claimIdx?: number;
  evaluated?: EvaluatedClaim;
}

function buildSegments(
  inputRaw: string,
  evaluatedClaims: EvaluatedClaim[]
): { segments: Segment[]; matchedCount: number } {
  const matches: Array<{
    start: number;
    end: number;
    claimIdx: number;
    evaluated: EvaluatedClaim;
  }> = [];

  evaluatedClaims.forEach((evaluated, claimIdx) => {
    const span = evaluated.claim.sourceSpan?.trim();
    if (!span || span.length < 4) return;
    const idx = inputRaw.indexOf(span);
    if (idx === -1) return;
    const end = idx + span.length;
    // Skip overlapping spans to keep clean editorial markup
    const overlaps = matches.some((m) => !(end <= m.start || idx >= m.end));
    if (!overlaps) {
      matches.push({ start: idx, end, claimIdx, evaluated });
    }
  });

  if (matches.length === 0) {
    return { segments: [{ text: inputRaw }], matchedCount: 0 };
  }

  matches.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: inputRaw.slice(cursor, m.start) });
    }
    segments.push({
      text: inputRaw.slice(m.start, m.end),
      claimIdx: m.claimIdx,
      evaluated: m.evaluated,
    });
    cursor = m.end;
  }
  if (cursor < inputRaw.length) {
    segments.push({ text: inputRaw.slice(cursor) });
  }
  return { segments, matchedCount: matches.length };
}

export function AnnotatedSpecimen({
  inputRaw,
  evaluatedClaims,
  activeClaimId,
  onSelectClaim,
}: AnnotatedSpecimenProps) {
  const { segments, matchedCount } = buildSegments(inputRaw, evaluatedClaims);

  return (
    <div className="border border-[#DAD6CB] bg-[#FDFCF9] p-4 sm:p-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE7DE] pb-2">
        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7B8291]">
            SPECIMEN UNDER REVIEW · 原文同行评审标本
          </span>
          {matchedCount > 0 && (
            <span className="font-mono-tech border border-[#0052D9]/25 bg-[#EDF3FE] px-1.5 py-0.5 text-[10px] font-semibold text-[#0052D9]">
              已标红定位 {matchedCount} 处宣称
            </span>
          )}
        </div>
        <span className="text-[11px] text-[#7B8291]">
          点击高亮句段可联动定位对应审稿结论；切换下方条件时标注色实时翻转
        </span>
      </div>

      <p className="text-[15px] leading-[1.95] text-[#1D222B]">
        {segments.map((seg, i) => {
          if (!seg.evaluated || seg.claimIdx === undefined) {
            return <span key={i}>{seg.text}</span>;
          }
          const meta = VERDICT_META[seg.evaluated.effectiveVerdict];
          const isActive = activeClaimId === seg.evaluated.claim.id;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelectClaim(seg.evaluated!.claim.id)}
              title={`点击查看 C${seg.claimIdx + 1} 审稿结论：${meta.label}`}
              className={`mx-0.5 inline cursor-pointer rounded-[2px] px-1 py-0.5 text-left underline decoration-2 underline-offset-4 transition-colors duration-200 ${meta.highlightClass} ${meta.underlineClass} ${
                isActive ? "font-semibold" : ""
              }`}
            >
              <span>{seg.text}</span>
              <sup className="font-mono-tech ml-1 inline-block rounded-[2px] bg-[#111318] px-1 py-0.5 text-[9.5px] font-bold leading-none text-white">
                C{seg.claimIdx + 1}
              </sup>
            </button>
          );
        })}
      </p>

      {/* Quick Claim Index Legend when input was short / didn't have exact substring spans */}
      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#EAE7DE] pt-2.5">
        {evaluatedClaims.map((ev, idx) => {
          const meta = VERDICT_META[ev.effectiveVerdict];
          const isActive = activeClaimId === ev.claim.id;
          return (
            <button
              key={ev.claim.id}
              type="button"
              onClick={() => onSelectClaim(ev.claim.id)}
              className={`inline-flex items-center gap-1.5 border px-2 py-0.5 text-[11px] transition ${
                isActive
                  ? "border-[#111318] bg-[#111318] text-white"
                  : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318]"
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: isActive ? "#FFFFFF" : meta.hex }}
              />
              <span className="font-mono-tech font-semibold">C{idx + 1}</span>
              <span>{meta.label}</span>
              {ev.flipped && (
                <span className="font-mono-tech text-[10px] opacity-80">⇄</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
