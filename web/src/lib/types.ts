export type VerdictType =
  | "supported"
  | "conditional"
  | "debunked"
  | "outdated"
  | "insufficient";

export interface EvidenceItem {
  id: string;
  source: "zhihu" | "global";
  title: string;
  url: string;
  contentType?: string;
  authorName: string;
  authorBadgeText?: string;
  voteUpCount?: number;
  commentCount?: number;
  authorityLevel?: string;
  editDate?: string;
  excerpt: string;
  verbatimVerified?: boolean;
  rawCharCount?: number;
  commentCounterpoint?: string;
  isHiddenGem?: boolean;
  hiddenGemReason?: string;
  isFollowedAuthor?: boolean;
}

export interface ConditionOverride {
  axisId: string;
  whenOptionId: string;
  newVerdict: VerdictType;
  overrideNote: string;
  triggerEvidenceId?: string;
}

export interface ClaimAudit {
  id: string;
  claimText: string;
  sourceSpan?: string;
  globalStance: string;
  zhihuReality: string;
  verdict: VerdictType;
  confidence: "high" | "medium" | "low";
  keyNuance: string;
  evidenceIds: string[];
  conditionOverrides: ConditionOverride[];
}

export interface FlipAxisOption {
  id: string;
  label: string;
  description: string;
}

export interface FlipAxis {
  id: string;
  label: string;
  options: FlipAxisOption[];
  defaultOptionId: string;
}

export interface SignalFunnel {
  totalScanned: number;
  zhihuRawCount: number;
  globalRawCount: number;
  filteredNoise: number;
  retainedEvidence: number;
  hiddenGemsFound: number;
  filterReasons: Array<{ label: string; count: number }>;
}

export interface VerifyReport {
  id: string;
  mode: "live" | "preset" | "mock";
  cached?: boolean;
  inputRaw: string;
  topicTitle: string;
  /** Direct one-sentence conclusion displayed as the main H1 headline */
  verdictHeadline?: string;
  /** Explicit overall truth verdict for the user's original proposition/question */
  overallVerdict?: VerdictType;
  generatedAt: string;
  latencyMs?: number;
  executiveVerdict: string;
  funnel: SignalFunnel;
  flipAxes: FlipAxis[];
  claims: ClaimAudit[];
  evidences: Record<string, EvidenceItem>;
  quotaNotice?: string;
}

export interface HotListItem {
  title: string;
  url: string;
  thumbnailUrl?: string;
  summary?: string;
}

export interface QuotaItem {
  apiId: string;
  apiName: string;
  totalQuota: number;
  totalUsed: number;
  remainingQuota: number;
}

export interface ZhihuMockAnswer {
  questionTitle: string;
  questionStats: string;
  authorName: string;
  authorBio: string;
  voteCount: string;
  commentCount: number;
  publishDate: string;
  paragraphs: string[];
}

export interface PresetEntry {
  id: string;
  tag: string;
  categoryCode: string;
  title: string;
  shortQuestion: string;
  inputPrompt: string;
  summary: string;
  zhihuAnswer: ZhihuMockAnswer;
  report: VerifyReport;
}

export type VerifyStreamEvent =
  | { type: "stage"; stage: 1 | 2 | 3; message: string; detail?: string }
  | {
      type: "plan";
      topicTitle: string;
      claimsPreview: Array<{ id: string; claimText: string; sourceSpan?: string }>;
      flipAxes: FlipAxis[];
      queries: { zhihu: string[]; global: string[] };
    }
  | {
      type: "evidence_ready";
      zhihuCount: number;
      globalCount: number;
      questionAnswersCount: number;
    }
  | { type: "report"; report: VerifyReport }
  | { type: "error"; message: string; code?: string };
