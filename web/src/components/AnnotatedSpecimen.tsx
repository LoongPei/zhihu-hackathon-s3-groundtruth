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
    <div className="border border-[#DAD6CB] bg-[#FDFCF9] px-4 py-3.5">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[#7B8291]">
        <span className="font-semibold text-[#4A5160]">
          原文标注{matchedCount > 0 ? `（点高亮句切换详情）` : ""}
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#0D7A5F]" /> 成立
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#B45309]" /> 看条件
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#CC2E28]" /> 不符
          </span>
        </div>
      </div>

      <p className="text-[14px] leading-[1.85] text-[#1D222B]">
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
              className={`mx-0.5 inline cursor-pointer rounded-[2px] px-1 py-0.5 text-left underline underline-offset-4 transition-colors duration-200 ${meta.highlightClass} ${meta.underlineClass} ${
                isActive ? "font-semibold decoration-[2.5px]" : "decoration-2 opacity-85 hover:opacity-100"
              }`}
            >
              <span>{seg.text}</span>
              <sup className="font-mono-tech ml-1 inline-block rounded-[2px] bg-[#111318] px-1 py-0.5 text-[9px] font-bold leading-none text-white">
                #{seg.claimIdx + 1}
              </sup>
            </button>
          );
        })}
      </p>
    </div>
  );
}
