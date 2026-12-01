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
  tagline: "全网负责宣称，知乎负责证伪",
  subtitle: "现实世界同行评审仪 · 知乎黑客松 S3 湾区共创季",
};

export const VERDICT_META: Record<
  VerdictType,
  {
    label: string;
    enCode: string;
    short: string;
    /** Scientific alignment axis from -1.0 (debunked) to +1.0 (supported) */
    axisValue: number;
    hex: string;
    bgHex: string;
    badgeClass: string;
    highlightClass: string;
    underlineClass: string;
  }
> = {
  supported: {
    label: "实测对齐",
    enCode: "ALIGNED",
    short: "对齐",
    axisValue: 0.82,
    hex: "#0D7A5F",
    bgHex: "#EAF6F1",
    badgeClass: "border-[#0D7A5F]/30 bg-[#EAF6F1] text-[#0A624C]",
    highlightClass: "bg-[#EAF6F1] text-[#0A5240]",
    underlineClass: "decoration-[#0D7A5F]",
  },
  conditional: {
    label: "有隐藏前提",
    enCode: "CONDITIONAL",
    short: "有前提",
    axisValue: 0.08,
    hex: "#B45309",
    bgHex: "#FDF4E6",
    badgeClass: "border-[#B45309]/30 bg-[#FDF4E6] text-[#92400E]",
    highlightClass: "bg-[#FDF4E6] text-[#78350F]",
    underlineClass: "decoration-[#B45309]",
  },
  debunked: {
    label: "口径翻车",
    enCode: "REFUTED",
    short: "翻车",
    axisValue: -0.82,
    hex: "#CC2E28",
    bgHex: "#FDEEEC",
    badgeClass: "border-[#CC2E28]/30 bg-[#FDEEEC] text-[#A8201B]",
    highlightClass: "bg-[#FDEEEC] text-[#8F1B17]",
    underlineClass: "decoration-[#CC2E28]",
  },
  outdated: {
    label: "信息已过时",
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
    label: "待社区实测",
    enCode: "UNVERIFIED",
    short: "待实测",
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

  lines.push(`# 【${BRAND.fullTitle} 实证复盘】${report.topicTitle}`);
  lines.push("");
  lines.push(
    `> **实证校准系数**：\`${formatAxisScore(avgAxis)}\`（标尺范围 \`-1.00\` 口径翻车 ↔ \`+1.00\` 实测对齐）`
  );
  lines.push(`> **总判断**：${report.executiveVerdict}`);
  lines.push("");

  if (report.flipAxes.length > 0) {
    const condSummary = report.flipAxes
      .map((axis) => {
        const opt = axis.options.find((o) => o.id === selectedOptions[axis.id]);
        return `${axis.label}：${opt?.label || "默认"}`;
      })
      .join(" ｜ ");
    lines.push(`**当前个人处境条件**：${condSummary}`);
    lines.push("");
  }

  lines.push("## 逐条宣称同行评审（全网宣称 × 知乎一线实测）");
  lines.push("");

  evaluated.forEach(({ claim, effectiveVerdict, axisScore, flipped, activeOverride }, idx) => {
    const meta = VERDICT_META[effectiveVerdict];
    const flipTag = flipped
      ? `（条件触发反转：${VERDICT_META[claim.verdict].label} → ${meta.label}）`
      : "";
    lines.push(`### ${idx + 1}. ${claim.claimText}`);
    lines.push(
      `- **审稿结论**：\`${meta.label} (${formatAxisScore(axisScore)})\`${flipTag}`
    );
    lines.push(`- **全网主流宣称**：${claim.globalStance}`);
    lines.push(`- **知乎一线实测**：${claim.zhihuReality}`);
    lines.push(
      `- **关键分水岭**：${activeOverride?.overrideNote || claim.keyNuance}`
    );

    const refs = claim.evidenceIds
      .map((id) => report.evidences[id])
      .filter(Boolean);
    if (refs.length > 0) {
      lines.push(
        `- **原文溯源**：${refs
          .map(
            (r) =>
              `[${r.source === "zhihu" ? "知乎" : "站外"} · ${r.title}](${r.url})`
          )
          .join("；")}`
      );
    }
    lines.push("");
  });

  const gems = Object.values(report.evidences).filter((e) => e.isHiddenGem);
  if (gems.length > 0) {
    lines.push("## 本次打捞出的知乎「沧海遗珠」高密度实测");
    lines.push("");
    gems.forEach((g) => {
      lines.push(
        `- **[${g.title}](${g.url})**（@${g.authorName}，赞同 ${g.voteUpCount ?? "-"}）：${g.hiddenGemReason || g.excerpt.slice(0, 80)}`
      );
    });
    lines.push("");
  }

  lines.push("---");
  lines.push(
    `*由「${BRAND.fullTitle}」基于知乎开放平台双源检索生成（扫描 ${report.funnel.totalScanned} 条 → 过滤 ${report.funnel.filteredNoise} 条低密度/重复内容 → 保留 ${report.funnel.retainedEvidence} 条可溯源实证）。*`
  );

  return lines.join("\n");
}
