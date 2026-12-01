import type {
  ClaimAudit,
  ConditionOverride,
  VerdictType,
  VerifyReport,
} from "@/lib/types";

export const BRAND = {
  cnName: "真尺",
  enName: "GroundTruth",
  fullTitle: "真尺 · GroundTruth",
  tagline: "全网看宣传，知乎看实测",
  subtitle: "用知乎一线实测核对网上说法 · 知乎黑客松 S3",
};

export const VERDICT_META: Record<
  VerdictType,
  {
    label: string;
    enCode: string;
    short: string;
    /** Alignment score from -1.0 (refuted) to +1.0 (verified) */
    axisValue: number;
    hex: string;
    bgHex: string;
    badgeClass: string;
    highlightClass: string;
    underlineClass: string;
  }
> = {
  supported: {
    label: "实测成立",
    enCode: "VERIFIED",
    short: "成立",
    axisValue: 0.82,
    hex: "#0D7A5F",
    bgHex: "#EAF6F1",
    badgeClass: "border-[#0D7A5F]/30 bg-[#EAF6F1] text-[#0A624C]",
    highlightClass: "bg-[#EAF6F1] text-[#0A5240]",
    underlineClass: "decoration-[#0D7A5F]",
  },
  conditional: {
    label: "有前提条件",
    enCode: "CONDITIONAL",
    short: "看条件",
    axisValue: 0.08,
    hex: "#B45309",
    bgHex: "#FDF4E6",
    badgeClass: "border-[#B45309]/30 bg-[#FDF4E6] text-[#92400E]",
    highlightClass: "bg-[#FDF4E6] text-[#78350F]",
    underlineClass: "decoration-[#B45309]",
  },
  debunked: {
    label: "与实测不符",
    enCode: "DISPUTED",
    short: "不符",
    axisValue: -0.82,
    hex: "#CC2E28",
    bgHex: "#FDEEEC",
    badgeClass: "border-[#CC2E28]/30 bg-[#FDEEEC] text-[#A8201B]",
    highlightClass: "bg-[#FDEEEC] text-[#8F1B17]",
    underlineClass: "decoration-[#CC2E28]",
  },
  outdated: {
    label: "信息过时",
    enCode: "OUTDATED",
    short: "过时",
    axisValue: -0.45,
    hex: "#525C6D",
    bgHex: "#EFEFF2",
    badgeClass: "border-[#525C6D]/30 bg-[#EFEFF2] text-[#3B4250]",
    highlightClass: "bg-[#EFEFF2] text-[#333945]",
    underlineClass: "decoration-[#525C6D]",
  },
  insufficient: {
    label: "样本不足",
    enCode: "INSUFFICIENT",
    short: "样本不足",
    axisValue: 0.0,
    hex: "#0052D9",
    bgHex: "#EDF3FE",
    badgeClass: "border-[#0052D9]/30 bg-[#EDF3FE] text-[#0040AD]",
    highlightClass: "bg-[#EDF3FE] text-[#003A9C]",
    underlineClass: "decoration-[#0052D9]",
  },
};

export interface EvaluatedClaim {
  claim: ClaimAudit;
  effectiveVerdict: VerdictType;
  axisScore: number;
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

function confidenceOffset(confidence: "high" | "medium" | "low"): number {
  if (confidence === "high") return 0.08;
  if (confidence === "low") return -0.08;
  return 0;
}

export function computeAxisScore(
  verdict: VerdictType,
  confidence: "high" | "medium" | "low"
): number {
  const base = VERDICT_META[verdict].axisValue;
  if (verdict === "insufficient") return 0;
  const delta = confidenceOffset(confidence);
  const raw = base >= 0 ? base + delta : base - delta;
  return Number(Math.max(-0.96, Math.min(0.96, raw)).toFixed(2));
}

export function formatAxisScore(val: number): string {
  const fixed = val.toFixed(2);
  return val > 0 ? `+${fixed}` : fixed;
}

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
      axisScore: computeAxisScore(claim.verdict, claim.confidence),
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
    axisScore: computeAxisScore(chosen.newVerdict, claim.confidence),
    flipped: chosen.newVerdict !== claim.verdict,
    activeOverride: chosen,
  };
}

export function buildZhihuReviewMarkdown(
  report: VerifyReport,
  selectedOptions: Record<string, string>
): string {
  const lines: string[] = [];
  const evaluated = report.claims.map((c) =>
    evaluateClaimWithConditions(c, selectedOptions)
  );
  const avgAxis =
    evaluated.length > 0
      ? evaluated.reduce((s, x) => s + x.axisScore, 0) / evaluated.length
      : 0;

  lines.push(`# ${report.topicTitle}（真尺核对记录）`);
  lines.push("");
  lines.push(
    `> 综合匹配度：\`${formatAxisScore(avgAxis)}\`（-1.00 与实测不符，+1.00 实测成立）`
  );
  lines.push(`> 核心结论：${report.executiveVerdict}`);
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

  lines.push("## 逐条核对");
  lines.push("");

  evaluated.forEach(
    ({ claim, effectiveVerdict, axisScore, flipped, activeOverride }, idx) => {
      const meta = VERDICT_META[effectiveVerdict];
      const flipTag = flipped
        ? `（条件变化：${VERDICT_META[claim.verdict].label} -> ${meta.label}）`
        : "";
      lines.push(`### ${idx + 1}. ${claim.claimText}`);
      lines.push(
        `- 核对结果：${meta.label}（${formatAxisScore(axisScore)}）${flipTag}`
      );
      lines.push(`- 全网常见说法：${claim.globalStance}`);
      lines.push(`- 知乎一线实测：${claim.zhihuReality}`);
      lines.push(
        `- 关键差异：${activeOverride?.overrideNote || claim.keyNuance}`
      );

      const refs = claim.evidenceIds
        .map((id) => report.evidences[id])
        .filter(Boolean);
      if (refs.length > 0) {
        lines.push(
          `- 原文链接：${refs
            .map(
              (r) =>
                `[${r.source === "zhihu" ? "知乎" : "站外"} · ${r.title}](${r.url})`
            )
            .join("；")}`
        );
      }
      lines.push("");
    }
  );

  const gems = Object.values(report.evidences).filter((e) => e.isHiddenGem);
  if (gems.length > 0) {
    lines.push("## 值得一看的低赞好答");
    lines.push("");
    gems.forEach((g) => {
      lines.push(
        `- [${g.title}](${g.url})（@${g.authorName}，${g.voteUpCount ?? "-"} 赞）：${g.hiddenGemReason || g.excerpt.slice(0, 80)}`
      );
    });
    lines.push("");
  }

  lines.push(
    `整理自「${BRAND.fullTitle}」：共检索 ${report.funnel.totalScanned} 条内容，过滤 ${report.funnel.filteredNoise} 条重复或低质信息，保留 ${report.funnel.retainedEvidence} 条参考来源。`
  );

  return lines.join("\n");
}
