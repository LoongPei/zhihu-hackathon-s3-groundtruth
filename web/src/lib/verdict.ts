import type {
  ClaimAudit,
  ConditionOverride,
  VerdictType,
  VerifyReport,
} from "@/lib/types";

export const BRAND = {
  cnName: "真尺",
  enName: "GroundTruth",
  fullTitle: "真尺",
  tagline: "全网看宣传，知乎看实测",
  subtitle: "贴一段宣传语或问题，用知乎一线实测帮你验真假。",
};

export const VERDICT_META: Record<
  VerdictType,
  {
    label: string;
    short: string;
    /** 0 = fully disputed, 50 = conditional, 100 = fully verified */
    meterPercent: number;
    hex: string;
    bgHex: string;
    pillClass: string;
    highlightClass: string;
    underlineClass: string;
  }
> = {
  supported: {
    label: "实测成立",
    short: "成立",
    meterPercent: 90,
    hex: "#16A34A",
    bgHex: "#ECFDF3",
    pillClass: "bg-[#ECFDF3] text-[#15803D]",
    highlightClass: "bg-[#ECFDF3] text-[#14532D]",
    underlineClass: "decoration-[#16A34A]",
  },
  conditional: {
    label: "看条件",
    short: "看条件",
    meterPercent: 52,
    hex: "#D97706",
    bgHex: "#FFFBEB",
    pillClass: "bg-[#FFFBEB] text-[#B45309]",
    highlightClass: "bg-[#FFFBEB] text-[#78350F]",
    underlineClass: "decoration-[#D97706]",
  },
  debunked: {
    label: "与实测不符",
    short: "不符",
    meterPercent: 12,
    hex: "#E11D48",
    bgHex: "#FFF1F2",
    pillClass: "bg-[#FFF1F2] text-[#BE123C]",
    highlightClass: "bg-[#FFF1F2] text-[#881337]",
    underlineClass: "decoration-[#E11D48]",
  },
  outdated: {
    label: "信息过时",
    short: "过时",
    meterPercent: 30,
    hex: "#64748B",
    bgHex: "#F1F5F9",
    pillClass: "bg-[#F1F5F9] text-[#475569]",
    highlightClass: "bg-[#F1F5F9] text-[#334155]",
    underlineClass: "decoration-[#64748B]",
  },
  insufficient: {
    label: "样本不足",
    short: "待实测",
    meterPercent: 50,
    hex: "#0066FF",
    bgHex: "#EFF6FF",
    pillClass: "bg-[#EFF6FF] text-[#0052CC]",
    highlightClass: "bg-[#EFF6FF] text-[#003D99]",
    underlineClass: "decoration-[#0066FF]",
  },
};

export interface EvaluatedClaim {
  claim: ClaimAudit;
  effectiveVerdict: VerdictType;
  meterPercent: number;
  flipped: boolean;
  activeOverride: ConditionOverride | null;
}

const VERDICT_SEVERITY: Record<VerdictType, number> = {
  debunked: 4,
  outdated: 3,
  conditional: 2,
  insufficient: 1,
  supported: 0,
};

export function evaluateClaimWithConditions(
  claim: ClaimAudit,
  selectedOptions: Record<string, string>
): EvaluatedClaim {
  const matchedOverrides = (claim.conditionOverrides || []).filter(
    (ov) => selectedOptions[ov.axisId] === ov.whenOptionId
  );

  if (matchedOverrides.length === 0) {
    return {
      claim,
      effectiveVerdict: claim.verdict,
      meterPercent: VERDICT_META[claim.verdict].meterPercent,
      flipped: false,
      activeOverride: null,
    };
  }

  const changing = matchedOverrides.filter((ov) => ov.newVerdict !== claim.verdict);
  const pool = changing.length > 0 ? changing : matchedOverrides;
  pool.sort(
    (a, b) => VERDICT_SEVERITY[b.newVerdict] - VERDICT_SEVERITY[a.newVerdict]
  );

  const chosen = pool[0];
  return {
    claim,
    effectiveVerdict: chosen.newVerdict,
    meterPercent: VERDICT_META[chosen.newVerdict].meterPercent,
    flipped: chosen.newVerdict !== claim.verdict,
    activeOverride: chosen,
  };
}

export interface OverallSummary {
  percent: number;
  headline: string;
  toneHex: string;
  pillClass: string;
  counts: Record<VerdictType, number>;
}

export function summarizeOverall(
  evaluated: EvaluatedClaim[],
  baseOverallVerdict?: VerdictType
): OverallSummary {
  const counts: Record<VerdictType, number> = {
    supported: 0,
    conditional: 0,
    debunked: 0,
    outdated: 0,
    insufficient: 0,
  };
  let flippedCount = 0;
  for (const item of evaluated) {
    counts[item.effectiveVerdict] += 1;
    if (item.flipped) flippedCount += 1;
  }

  const total = Math.max(evaluated.length, 1);
  const avgFromClaims = Math.round(
    evaluated.reduce((s, item) => s + item.meterPercent, 0) / total
  );

  // When in baseline state (no user condition flips) and backend gave an explicit overallVerdict,
  // anchor the gauge & label to it so the visual meter NEVER contradicts the headline conclusion.
  if (flippedCount === 0 && baseOverallVerdict) {
    if (baseOverallVerdict === "debunked") {
      return {
        percent: Math.min(avgFromClaims, 18),
        headline: "与实测/事实不符",
        toneHex: "#E11D48",
        pillClass: "bg-[#FFF1F2] text-[#BE123C]",
        counts,
      };
    }
    if (baseOverallVerdict === "outdated") {
      return {
        percent: Math.min(avgFromClaims, 32),
        headline: "信息已过时",
        toneHex: "#64748B",
        pillClass: "bg-[#F1F5F9] text-[#475569]",
        counts,
      };
    }
    if (baseOverallVerdict === "insufficient") {
      return {
        percent: 50,
        headline: "社区实测样本不足",
        toneHex: "#0066FF",
        pillClass: "bg-[#EFF6FF] text-[#0052CC]",
        counts,
      };
    }
    if (baseOverallVerdict === "conditional") {
      const clamped = Math.max(36, Math.min(64, avgFromClaims));
      return {
        percent: clamped,
        headline: "部分成立，很看个人条件",
        toneHex: "#D97706",
        pillClass: "bg-[#FFFBEB] text-[#B45309]",
        counts,
      };
    }
    if (baseOverallVerdict === "supported") {
      return {
        percent: Math.max(avgFromClaims, 80),
        headline: "基本与实测一致",
        toneHex: "#16A34A",
        pillClass: "bg-[#ECFDF3] text-[#15803D]",
        counts,
      };
    }
  }

  if (counts.supported === evaluated.length && evaluated.length > 0) {
    return {
      percent: avgFromClaims,
      headline: "基本与实测一致",
      toneHex: "#16A34A",
      pillClass: "bg-[#ECFDF3] text-[#15803D]",
      counts,
    };
  }
  if (counts.debunked >= Math.ceil(total * 0.6)) {
    return {
      percent: avgFromClaims,
      headline: "多数说法与实测不符",
      toneHex: "#E11D48",
      pillClass: "bg-[#FFF1F2] text-[#BE123C]",
      counts,
    };
  }
  if (counts.supported > counts.debunked && avgFromClaims >= 62) {
    return {
      percent: avgFromClaims,
      headline: "整体靠谱，局部看条件",
      toneHex: "#16A34A",
      pillClass: "bg-[#ECFDF3] text-[#15803D]",
      counts,
    };
  }
  return {
    percent: avgFromClaims,
    headline: "部分成立，很看个人条件",
    toneHex: "#D97706",
    pillClass: "bg-[#FFFBEB] text-[#B45309]",
    counts,
  };
}

export function buildZhihuCommentDraft(
  report: VerifyReport,
  selectedOptions: Record<string, string>
): string {
  const evaluated = report.claims.map((c) =>
    evaluateClaimWithConditions(c, selectedOptions)
  );
  const disputedOrCond = evaluated.filter(
    (x) => x.effectiveVerdict !== "supported"
  );
  const picks = (disputedOrCond.length > 0 ? disputedOrCond : evaluated).slice(
    0,
    2
  );

  const condText =
    report.flipAxes.length > 0
      ? report.flipAxes
          .map((a) => {
            const opt = a.options.find((o) => o.id === selectedOptions[a.id]);
            return opt?.label;
          })
          .filter(Boolean)
          .join("、")
      : "";

  const lines: string[] = [];
  lines.push(
    `补充一点站内一线实测视角${condText ? `（按「${condText}」情况看）` : ""}：`
  );
  picks.forEach((item, i) => {
    const firstZhihuRef = item.claim.evidenceIds
      .map((id) => report.evidences[id])
      .find((e) => e?.source === "zhihu");
    lines.push(
      `${i + 1}. 关于「${item.claim.sourceSpan || item.claim.claimText}」：${
        item.activeOverride?.overrideNote || item.claim.keyNuance
      }${firstZhihuRef ? `（参考 @${firstZhihuRef.authorName} 实测）` : ""}`
    );
  });
  return lines.join("\n");
}

export function buildZhihuReviewMarkdown(
  report: VerifyReport,
  selectedOptions: Record<string, string>
): string {
  const evaluated = report.claims.map((c) =>
    evaluateClaimWithConditions(c, selectedOptions)
  );
  const overall = summarizeOverall(evaluated, report.overallVerdict);

  const lines: string[] = [];
  lines.push(`# ${report.verdictHeadline || report.topicTitle}`);
  lines.push("");
  lines.push(`> 核验结论：**${overall.headline}**`);
  lines.push(`> ${report.executiveVerdict}`);
  lines.push("");

  if (report.flipAxes.length > 0) {
    const condSummary = report.flipAxes
      .map((axis) => {
        const opt = axis.options.find((o) => o.id === selectedOptions[axis.id]);
        return `${axis.label}：${opt?.label || "默认"}`;
      })
      .join(" / ");
    lines.push(`当前条件：${condSummary}`);
    lines.push("");
  }

  evaluated.forEach(({ claim, effectiveVerdict, flipped, activeOverride }, idx) => {
    const meta = VERDICT_META[effectiveVerdict];
    lines.push(`### ${idx + 1}. ${claim.claimText}`);
    lines.push(
      `- 结论：${meta.label}${
        flipped
          ? `（已随条件从「${VERDICT_META[claim.verdict].short}」变为「${meta.short}」）`
          : ""
      }`
    );
    lines.push(`- 常见说法：${claim.globalStance}`);
    lines.push(`- 知乎实测：${claim.zhihuReality}`);
    lines.push(`- 关键点：${activeOverride?.overrideNote || claim.keyNuance}`);

    const refs = claim.evidenceIds
      .map((id) => report.evidences[id])
      .filter(Boolean);
    if (refs.length > 0) {
      lines.push(
        `- 原文：${refs
          .map(
            (r) =>
              `[${r.source === "zhihu" ? "知乎" : "站外"} · ${r.title}](${r.url})`
          )
          .join("；")}`
      );
    }
    lines.push("");
  });

  lines.push(`整理自「真尺 GroundTruth」· 所有结论均附知乎原帖链接`);
  return lines.join("\n");
}
