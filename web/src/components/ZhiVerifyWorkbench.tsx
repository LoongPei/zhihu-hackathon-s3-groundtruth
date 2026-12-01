"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileDown,
  Flame,
  Loader2,
  LogIn,
  LogOut,
  MessageSquareWarning,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Train,
} from "lucide-react";
import { AnnotatedSpecimen } from "@/components/AnnotatedSpecimen";
import { CalibrationInstrument } from "@/components/CalibrationInstrument";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { ExportMarkdownModal } from "@/components/ExportMarkdownModal";
import { GroundTruthMark } from "@/components/GroundTruthMark";
import {
  BRAND,
  buildZhihuReviewMarkdown,
  evaluateClaimWithConditions,
  formatAxisScore,
  VERDICT_META,
} from "@/lib/verdict";
import type {
  EvidenceItem,
  FlipAxis,
  HotListItem,
  PresetEntry,
  QuotaItem,
  VerdictType,
  VerifyReport,
  VerifyStreamEvent,
} from "@/lib/types";

type ViewMode = "home" | "loading" | "result";

interface AuthState {
  oauthConfigured: boolean;
  authenticated: boolean;
  user: {
    uid: string;
    fullname: string;
    headline?: string;
    followeeCount: number;
  } | null;
}

interface QuotaState {
  live: boolean;
  llmProvider: string;
  quotas: QuotaItem[];
  error?: string;
}

interface StreamProgress {
  stage: 1 | 2 | 3;
  message: string;
  detail?: string;
  topicTitle?: string;
  claimsPreview?: Array<{ id: string; claimText: string }>;
  evidenceCounts?: { zhihu: number; global: number; qa: number };
}

function defaultOptionsFromAxes(axes: FlipAxis[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const axis of axes) {
    res[axis.id] = axis.defaultOptionId || axis.options[0]?.id || "";
  }
  return res;
}

function presetIcon(id: string) {
  if (id.includes("sglang")) return <Cpu className="h-4 w-4 text-[#0052D9]" />;
  if (id.includes("commute")) return <Train className="h-4 w-4 text-[#0052D9]" />;
  return <ShoppingBag className="h-4 w-4 text-[#0052D9]" />;
}

export function ZhiVerifyWorkbench({ presets }: { presets: PresetEntry[] }) {
  // Start in ultra-clean Home state so new users know immediately what to do
  const [viewMode, setViewMode] = useState<ViewMode>("home");
  const [input, setInput] = useState("");
  const [activeReport, setActiveReport] = useState<VerifyReport | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [showAllClaims, setShowAllClaims] = useState(false);
  const [sourcesExpanded, setSourcesExpanded] = useState(false);

  const [streamProgress, setStreamProgress] = useState<StreamProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [hotList, setHotList] = useState<HotListItem[]>([]);
  const [hotLoading, setHotLoading] = useState(true);
  const [quotaState, setQuotaState] = useState<QuotaState | null>(null);
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [authTip, setAuthTip] = useState<string | null>(null);

  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceItem | null>(null);
  const [exportMarkdown, setExportMarkdown] = useState<string | null>(null);
  const [evidenceFilter, setEvidenceFilter] = useState<
    "all" | "zhihu" | "gems" | "global"
  >("all");

  const abortRef = useRef<AbortController | null>(null);

  const refreshStatus = async () => {
    try {
      const [qRes, aRes] = await Promise.all([
        fetch("/api/zhihu/quota", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()),
      ]);
      setQuotaState(qRes);
      setAuthState(aRes);
    } catch {
      // ignore transient network errors
    }
  };

  useEffect(() => {
    refreshStatus();
    fetch("/api/zhihu/hot", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.items)) setHotList(data.items);
      })
      .catch(() => {})
      .finally(() => setHotLoading(false));

    // Support direct share link like /?demo=preset-sglang-vllm
    const demoId = new URLSearchParams(window.location.search).get("demo");
    if (demoId) {
      const matched = presets.find((p) => p.id === demoId);
      if (matched) openPreset(matched);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goHome = () => {
    abortRef.current?.abort();
    setStreamProgress(null);
    setErrorMsg(null);
    setViewMode("home");
  };

  const openPreset = (preset: PresetEntry) => {
    abortRef.current?.abort();
    setStreamProgress(null);
    setErrorMsg(null);
    setInput(preset.inputPrompt);
    setActiveReport(preset.report);
    setSelectedOptions(defaultOptionsFromAxes(preset.report.flipAxes));
    setActiveClaimId(preset.report.claims[0]?.id || null);
    setShowAllClaims(false);
    setSourcesExpanded(false);
    setEvidenceFilter("all");
    setViewMode("result");
  };

  const runLiveVerify = async (rawText?: string, bypassCache = false) => {
    const queryText = (rawText ?? input).trim();
    if (queryText.length < 2) {
      setErrorMsg("请先输入一段说法、问题或知乎链接。");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setInput(queryText);
    setErrorMsg(null);
    setViewMode("loading");
    setStreamProgress({
      stage: 1,
      message: "正在拆解里面的关键说法…",
    });

    try {
      const resp = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: queryText, bypassCache }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson?.error || `请求失败 (HTTP ${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedReport = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const line = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as VerifyStreamEvent;

          if (payload.type === "stage") {
            setStreamProgress((prev) => ({
              ...(prev || { stage: payload.stage, message: payload.message }),
              stage: payload.stage,
              message: payload.message,
              detail: payload.detail,
            }));
          } else if (payload.type === "plan") {
            setStreamProgress((prev) => ({
              ...(prev || { stage: 1, message: "已拆出待核对说法" }),
              topicTitle: payload.topicTitle,
              claimsPreview: payload.claimsPreview,
            }));
          } else if (payload.type === "evidence_ready") {
            setStreamProgress((prev) => ({
              ...(prev || { stage: 2, message: "来源已找齐" }),
              evidenceCounts: {
                zhihu: payload.zhihuCount,
                global: payload.globalCount,
                qa: payload.questionAnswersCount,
              },
            }));
          } else if (payload.type === "report") {
            receivedReport = true;
            setActiveReport(payload.report);
            setSelectedOptions(defaultOptionsFromAxes(payload.report.flipAxes));
            setActiveClaimId(payload.report.claims[0]?.id || null);
            setShowAllClaims(false);
            setSourcesExpanded(false);
            setEvidenceFilter("all");
            setStreamProgress(null);
            setViewMode("result");
            refreshStatus();
          } else if (payload.type === "error") {
            setErrorMsg(payload.message);
            setStreamProgress(null);
            setViewMode(activeReport ? "result" : "home");
          }
        }
      }

      if (!receivedReport) {
        setViewMode(activeReport ? "result" : "home");
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setErrorMsg((err as Error)?.message || "请求中断或网络异常，请重试。");
        setViewMode(activeReport ? "result" : "home");
      }
      setStreamProgress(null);
    }
  };

  const evaluatedClaims = useMemo(() => {
    if (!activeReport) return [];
    return activeReport.claims.map((claim) =>
      evaluateClaimWithConditions(claim, selectedOptions)
    );
  }, [activeReport, selectedOptions]);

  const flippedCount = useMemo(
    () => evaluatedClaims.filter((c) => c.flipped).length,
    [evaluatedClaims]
  );

  const verdictCounts = useMemo(() => {
    const counts: Record<VerdictType, number> = {
      supported: 0,
      conditional: 0,
      debunked: 0,
      outdated: 0,
      insufficient: 0,
    };
    evaluatedClaims.forEach((c) => {
      counts[c.effectiveVerdict] += 1;
    });
    return counts;
  }, [evaluatedClaims]);

  const isDefaultConditions = useMemo(() => {
    if (!activeReport) return true;
    return activeReport.flipAxes.every(
      (axis) =>
        selectedOptions[axis.id] ===
        (axis.defaultOptionId || axis.options[0]?.id)
    );
  }, [activeReport, selectedOptions]);

  const filteredEvidences = useMemo(() => {
    if (!activeReport) return [];
    const all = Object.values(activeReport.evidences);
    if (evidenceFilter === "zhihu") return all.filter((e) => e.source === "zhihu");
    if (evidenceFilter === "global") return all.filter((e) => e.source === "global");
    if (evidenceFilter === "gems") return all.filter((e) => e.isHiddenGem);
    return all;
  }, [activeReport, evidenceFilter]);

  const activeClaimIndex = useMemo(() => {
    const idx = evaluatedClaims.findIndex((c) => c.claim.id === activeClaimId);
    return idx >= 0 ? idx : 0;
  }, [evaluatedClaims, activeClaimId]);

  const handleOAuthClick = () => {
    if (authState?.oauthConfigured) {
      window.location.href = "/api/auth/login";
    } else {
      setAuthTip(
        "知乎 OAuth 凭证将在 12 月 5 日赛事建项后开放，接入后会自动标出你关注的答主。现在无需登录即可直接使用。"
      );
      setTimeout(() => setAuthTip(null), 5000);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    refreshStatus();
  };

  const renderClaimCard = (
    item: (typeof evaluatedClaims)[number],
    idx: number
  ) => {
    const { claim, effectiveVerdict, axisScore, flipped, activeOverride } = item;
    const meta = VERDICT_META[effectiveVerdict];
    const baseMeta = VERDICT_META[claim.verdict];
    const triggerEvidence = activeOverride?.triggerEvidenceId
      ? activeReport?.evidences[activeOverride.triggerEvidenceId]
      : null;

    return (
      <article
        key={claim.id}
        className="border border-[#111318]/20 bg-[#FDFCF9]"
      >
        {/* Top verdict bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE7DE] bg-[#F6F5F0]/75 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech bg-[#111318] px-2 py-0.5 text-xs font-bold text-white">
              #{idx + 1}
            </span>
            <span
              className={`font-mono-tech border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}
            >
              {meta.label} · {formatAxisScore(axisScore)}
            </span>
            {flipped && (
              <span className="bg-[#0052D9] px-2 py-0.5 text-[11px] font-semibold text-white">
                ⇄ {baseMeta.short} → {meta.short}
              </span>
            )}
          </div>
          <span className="text-[11px] text-[#7B8291]">
            把握度：{claim.confidence === "high" ? "高" : claim.confidence === "low" ? "低" : "中"}
          </span>
        </div>

        {/* Statement */}
        <div className="px-5 pt-4">
          <h3 className="text-base font-bold leading-snug text-[#111318]">
            「{claim.claimText}」
          </h3>
        </div>

        {/* Visual Two-Column Compare */}
        <div className="mt-4 grid border-y border-[#EAE7DE] md:grid-cols-2 md:divide-x md:divide-[#EAE7DE]">
          <div className="p-4 sm:p-5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#7B8291]">
              <span className="h-2 w-2 rounded-full bg-[#9AA0AE]" />
              <span>全网常见说法</span>
            </div>
            <p className="text-sm leading-relaxed text-[#4A5160]">
              {claim.globalStance}
            </p>
          </div>
          <div className="bg-[#EDF3FE]/30 p-4 sm:p-5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0052D9]">
              <span className="h-2 w-2 rounded-full bg-[#0052D9]" />
              <span>知乎一线实测</span>
            </div>
            <p className="text-sm leading-relaxed text-[#111318]">
              {claim.zhihuReality}
            </p>
          </div>
        </div>

        {/* Key Difference / Flip Notice */}
        <div
          className={`px-5 py-3 text-xs leading-relaxed ${
            flipped
              ? "border-b border-[#0052D9]/25 bg-[#EDF3FE] text-[#003A9C]"
              : "border-b border-[#EAE7DE] bg-[#F6F5F0]/45 text-[#4A5160]"
          }`}
        >
          <span className="mr-1.5 font-bold">
            {flipped ? "当前条件下：" : "关键区别："}
          </span>
          <span className="font-medium text-[#111318]">
            {activeOverride?.overrideNote || claim.keyNuance}
          </span>
          {flipped && triggerEvidence && (
            <button
              type="button"
              onClick={() => setSelectedEvidence(triggerEvidence)}
              className="ml-2 font-semibold text-[#0052D9] underline underline-offset-4 hover:text-[#111318]"
            >
              看触发依据 [{triggerEvidence.id}]
            </button>
          )}
        </div>

        {/* Citation Chips */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3">
          <span className="text-xs text-[#7B8291]">出处：</span>
          {claim.evidenceIds.map((evId) => {
            const ev = activeReport?.evidences[evId];
            if (!ev) return null;
            return (
              <button
                key={evId}
                type="button"
                onClick={() => setSelectedEvidence(ev)}
                className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition ${
                  ev.source === "zhihu"
                    ? "border-[#0052D9]/30 bg-white text-[#111318] hover:border-[#0052D9] hover:bg-[#EDF3FE]"
                    : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318]"
                }`}
              >
                <span
                  className={`font-mono-tech font-bold ${
                    ev.source === "zhihu" ? "text-[#0052D9]" : "text-[#4A5160]"
                  }`}
                >
                  [{ev.id}]
                </span>
                <span className="max-w-[130px] truncate">@{ev.authorName}</span>
                {ev.voteUpCount !== undefined && (
                  <span className="font-mono-tech text-[10.5px] text-[#7B8291]">
                    {ev.voteUpCount}赞
                  </span>
                )}
                {ev.isHiddenGem && (
                  <span className="bg-[#0052D9] px-1 text-[10px] font-semibold text-white">
                    低赞好答
                  </span>
                )}
                {ev.commentCounterpoint && (
                  <MessageSquareWarning className="h-3 w-3 text-[#B45309]" />
                )}
                {ev.isFollowedAuthor && (
                  <Star className="h-3 w-3 text-[#B45309]" />
                )}
              </button>
            );
          })}
        </div>
      </article>
    );
  };

  return (
    <div className="flex min-h-screen flex-col">
      <div className="ruler-ticks-top w-full border-b border-[#DAD6CB]/70 bg-[#FDFCF9]" />

      {/* Minimal Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DAD6CB]/80 bg-[#F6F5F0]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={goHome}
              className="group flex items-center gap-2.5 text-left"
              title="回到首页"
            >
              <GroundTruthMark
                size={28}
                className="text-[#111318] transition-transform duration-300 group-hover:rotate-45"
              />
              <span className="text-base font-extrabold tracking-tight text-[#111318]">
                {BRAND.cnName}
              </span>
              <span className="font-mono-tech text-xs font-semibold tracking-[0.06em] text-[#0052D9]">
                {BRAND.enName}
              </span>
            </button>

            {viewMode !== "home" && (
              <button
                type="button"
                onClick={goHome}
                className="inline-flex items-center gap-1 border border-[#DAD6CB] bg-[#FDFCF9] px-2.5 py-1 text-xs font-medium text-[#4A5160] transition hover:border-[#111318] hover:text-[#111318]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> 换个话题
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <div className="hidden items-center gap-1.5 px-2 py-1 text-[11px] text-[#7B8291] sm:flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  quotaState?.live ? "bg-[#0D7A5F]" : "bg-[#B45309]"
                }`}
              />
              <span>{quotaState?.live ? "知乎接口在线" : "演示模式"}</span>
            </div>

            {authState?.authenticated && authState.user ? (
              <div className="flex items-center gap-2 border border-[#111318] bg-[#111318] px-2.5 py-1 text-[11px] text-white">
                <span className="font-semibold">{authState.user.fullname}</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-white/70 hover:text-white"
                  title="退出登录"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOAuthClick}
                className="inline-flex items-center gap-1.5 border border-[#DAD6CB] bg-[#FDFCF9] px-3 py-1 text-[11px] font-semibold text-[#111318] transition hover:border-[#111318]"
              >
                <LogIn className="h-3.5 w-3.5 text-[#0052D9]" />
                <span>知乎登录</span>
              </button>
            )}
          </div>
        </div>
        {authTip && (
          <div className="border-t border-[#0052D9]/20 bg-[#EDF3FE] px-4 py-2 text-center text-xs text-[#0040AD]">
            {authTip}
          </div>
        )}
      </header>

      {/* ============================================================
          VIEW 1: CLEAN HOME (GPT / Gemini-style focused entry)
         ============================================================ */}
      {viewMode === "home" && (
        <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
          {/* Focused Center Masthead */}
          <div className="text-center">
            <div className="mb-4 inline-flex items-center gap-2 border border-[#DAD6CB] bg-[#FDFCF9] px-3 py-1 text-xs text-[#4A5160]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0052D9]" />
              <span>知乎黑客松 S3 · AI × 知识与探索</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#111318] sm:text-[42px] sm:leading-[1.15]">
              {BRAND.tagline}
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-[#4A5160] sm:text-base">
              贴一段网上的产品宣传、技术评测或攻略，用知乎一线实测帮你验真假。
            </p>
          </div>

          {/* Single Clean Composer Box */}
          <div className="mt-8 border border-[#111318]/25 bg-[#FDFCF9] p-3 shadow-[0_8px_30px_rgba(17,19,24,0.05)] sm:p-4">
            <textarea
              rows={3}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  runLiveVerify(input, false);
                }
              }}
              placeholder="把想核对的一段宣传语、一个纠结的决定，或知乎问题链接贴在这里…（回车直接开始）"
              className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed text-[#111318] placeholder:text-[#9AA0AE] outline-none"
            />
            <div className="mt-2 flex items-center justify-between border-t border-[#EAE7DE] pt-3">
              <span className="text-xs text-[#7B8291]">
                自动核对全网与知乎实测 · 每条结论直链原回答
              </span>
              <button
                type="button"
                onClick={() => runLiveVerify(input, false)}
                className="inline-flex items-center gap-2 bg-[#0052D9] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#111318]"
              >
                <Search className="h-3.5 w-3.5" />
                <span>开始核验</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-3 flex items-center gap-2 border border-[#CC2E28]/30 bg-[#FDEEEC] px-4 py-2.5 text-xs text-[#A8201B]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 3 Clean Visual Example Cards (1-click instant demo) */}
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between text-xs text-[#7B8291]">
              <span>不知道输什么？点一个直接体验</span>
              <span className="font-mono-tech text-[11px]">秒开示例</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openPreset(p)}
                  className="group flex flex-col justify-between border border-[#DAD6CB] bg-[#FDFCF9] p-4 text-left transition hover:border-[#0052D9] hover:shadow-xs"
                >
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="flex h-7 w-7 items-center justify-center bg-[#EDF3FE]">
                        {presetIcon(p.id)}
                      </span>
                      <span className="text-[11px] font-medium text-[#7B8291]">
                        {p.tag}
                      </span>
                    </div>
                    <div className="text-sm font-bold leading-snug text-[#111318] group-hover:text-[#0052D9]">
                      {p.title}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-[#7B8291]">
                    <span>点开看交互标尺</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0052D9]" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Minimal Live Hot Topics Ribbon */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A8201B]">
              <Flame className="h-3.5 w-3.5" /> 今日热榜：
            </span>
            {hotLoading ? (
              <span className="text-xs text-[#7B8291]">加载中…</span>
            ) : hotList.length > 0 ? (
              hotList.slice(0, 3).map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    runLiveVerify(`${item.title}\n参考问题：${item.url}`, false)
                  }
                  className="border border-[#DAD6CB] bg-[#FDFCF9] px-2.5 py-1 text-xs text-[#4A5160] transition hover:border-[#0052D9] hover:text-[#0052D9]"
                >
                  {item.title.length > 15 ? `${item.title.slice(0, 15)}…` : item.title}
                </button>
              ))
            ) : null}
          </div>
        </main>
      )}

      {/* ============================================================
          VIEW 2: LIVE SCANNING PROGRESS (Clean centered card)
         ============================================================ */}
      {viewMode === "loading" && streamProgress && (
        <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col justify-center px-4 py-12 sm:px-6">
          <div className="border border-[#DAD6CB] bg-[#FDFCF9] p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center bg-[#EDF3FE] text-[#0052D9]">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <div>
                <div className="text-base font-bold text-[#111318]">
                  {streamProgress.message}
                </div>
                {streamProgress.detail && (
                  <p className="mt-0.5 text-xs text-[#7B8291]">
                    {streamProgress.detail}
                  </p>
                )}
              </div>
            </div>

            {/* 3-Step Visual Stepper */}
            <div className="mt-6 grid grid-cols-3 gap-2">
              {[
                { step: 1, label: "1. 拆解说法" },
                { step: 2, label: "2. 搜全网与知乎" },
                { step: 3, label: "3. 对照出结论" },
              ].map((s) => {
                const done = streamProgress.stage > s.step;
                const active = streamProgress.stage === s.step;
                return (
                  <div
                    key={s.step}
                    className={`border px-3 py-2 text-center text-xs font-semibold transition ${
                      active
                        ? "border-[#0052D9] bg-[#EDF3FE] text-[#0052D9]"
                        : done
                        ? "border-[#0D7A5F]/30 bg-[#EAF6F1] text-[#0A624C]"
                        : "border-[#EAE7DE] bg-[#F6F5F0] text-[#9AA0AE]"
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>

            {streamProgress.evidenceCounts && (
              <div className="mt-4 flex items-center justify-between border border-[#EAE7DE] bg-[#F6F5F0] px-3.5 py-2 text-xs text-[#4A5160]">
                <span>已抓到一手来源</span>
                <span className="font-mono-tech font-semibold text-[#0052D9]">
                  知乎 {streamProgress.evidenceCounts.zhihu} 条 · 站外{" "}
                  {streamProgress.evidenceCounts.global} 条
                </span>
              </div>
            )}

            {streamProgress.claimsPreview && streamProgress.claimsPreview.length > 0 && (
              <div className="mt-5 border-t border-[#EAE7DE] pt-4">
                <div className="mb-2 text-xs font-semibold text-[#4A5160]">
                  即将核对以下 {streamProgress.claimsPreview.length} 个要点：
                </div>
                <div className="space-y-1.5">
                  {streamProgress.claimsPreview.map((c, i) => (
                    <div
                      key={c.id}
                      className="flex items-start gap-2 bg-[#F6F5F0] px-3 py-2 text-xs text-[#1D222B]"
                    >
                      <span className="font-mono-tech font-bold text-[#0052D9]">
                        #{i + 1}
                      </span>
                      <span>{c.claimText}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={goHome}
                className="text-xs text-[#7B8291] hover:text-[#111318]"
              >
                取消并返回
              </button>
            </div>
          </div>
        </main>
      )}

      {/* ============================================================
          VIEW 3: FOCUSED INTERACTIVE RESULT WORKBENCH
         ============================================================ */}
      {viewMode === "result" && activeReport && (
        <main className="mx-auto w-full max-w-[1160px] flex-1 space-y-5 px-4 py-6 sm:px-6">
          {errorMsg && (
            <div className="flex items-center gap-2 border border-[#CC2E28]/30 bg-[#FDEEEC] px-4 py-2.5 text-xs text-[#A8201B]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TOP FOLD: Verdict + Interactive Condition Pills (Left 7) paired right next to Live Visual Scale (Right 5) */}
          <section className="grid items-stretch gap-5 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-4 border border-[#DAD6CB] bg-[#FDFCF9] p-5 lg:col-span-7">
              <div>
                {/* Header + Actions */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold ${
                          activeReport.mode === "live"
                            ? "bg-[#EAF6F1] text-[#0A624C]"
                            : "bg-[#F6F5F0] text-[#4A5160]"
                        }`}
                      >
                        {activeReport.mode === "live" ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            {activeReport.cached ? "实时检索（缓存）" : "实时检索"}
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3 w-3 text-[#0052D9]" /> 示例
                          </>
                        )}
                      </span>
                      {activeReport.latencyMs && (
                        <span className="font-mono-tech text-[11px] text-[#7B8291]">
                          {(activeReport.latencyMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                    <h1 className="text-xl font-extrabold tracking-tight text-[#111318] sm:text-2xl">
                      {activeReport.topicTitle}
                    </h1>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {activeReport.mode === "preset" && (
                      <button
                        type="button"
                        onClick={() => runLiveVerify(activeReport.inputRaw, true)}
                        className="inline-flex items-center gap-1 border border-[#0052D9]/30 bg-[#EDF3FE] px-2.5 py-1.5 text-xs font-semibold text-[#0052D9] transition hover:bg-[#0052D9] hover:text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> 实时重跑
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExportMarkdown(
                          buildZhihuReviewMarkdown(activeReport, selectedOptions)
                        )
                      }
                      className="inline-flex items-center gap-1 border border-[#DAD6CB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111318] transition hover:border-[#111318]"
                    >
                      <FileDown className="h-3.5 w-3.5" /> 导出
                    </button>
                  </div>
                </div>

                {/* Visual Verdict Proportion Bar */}
                <div className="mt-4">
                  <div className="flex h-2.5 w-full overflow-hidden bg-[#EAE7DE]">
                    {evaluatedClaims.map((c) => (
                      <button
                        key={c.claim.id}
                        type="button"
                        onClick={() => setActiveClaimId(c.claim.id)}
                        style={{
                          width: `${100 / Math.max(evaluatedClaims.length, 1)}%`,
                          backgroundColor: VERDICT_META[c.effectiveVerdict].hex,
                        }}
                        className="h-full border-r border-white/60 transition-colors duration-300 last:border-r-0"
                        title={`点此查看：${c.claim.claimText}`}
                      />
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs">
                    {verdictCounts.supported > 0 && (
                      <span className="font-semibold text-[#0D7A5F]">
                        ● 成立 {verdictCounts.supported}
                      </span>
                    )}
                    {verdictCounts.conditional > 0 && (
                      <span className="font-semibold text-[#B45309]">
                        ● 看条件 {verdictCounts.conditional}
                      </span>
                    )}
                    {verdictCounts.debunked > 0 && (
                      <span className="font-semibold text-[#CC2E28]">
                        ● 不符 {verdictCounts.debunked}
                      </span>
                    )}
                    {verdictCounts.outdated > 0 && (
                      <span className="font-semibold text-[#525C6D]">
                        ● 过时 {verdictCounts.outdated}
                      </span>
                    )}
                    {verdictCounts.insufficient > 0 && (
                      <span className="font-semibold text-[#0052D9]">
                        ● 样本不足 {verdictCounts.insufficient}
                      </span>
                    )}
                  </div>
                </div>

                {/* Short Executive Verdict */}
                <p className="mt-3.5 border-l-2 border-[#0052D9] pl-3.5 text-sm leading-relaxed text-[#1D222B]">
                  {activeReport.executiveVerdict}
                </p>
              </div>

              {/* Compact Same-Screen Condition Switcher (directly drives right SVG!) */}
              {activeReport.flipAxes.length > 0 && (
                <div className="border-t border-[#EAE7DE] pt-4">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#111318]">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#0052D9]" />
                      <span>切换你的情况，右侧标尺实时重算</span>
                    </div>
                    {!isDefaultConditions && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedOptions(
                            defaultOptionsFromAxes(activeReport.flipAxes)
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7B8291] hover:text-[#111318]"
                      >
                        <RotateCcw className="h-3 w-3" /> 恢复默认
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {activeReport.flipAxes.map((axis) => (
                      <div
                        key={axis.id}
                        className="flex flex-wrap items-center gap-2 text-xs"
                      >
                        <span className="w-28 shrink-0 text-[#7B8291]">
                          {axis.label}
                        </span>
                        <div className="flex flex-1 flex-wrap gap-1.5">
                          {axis.options.map((opt) => {
                            const active = selectedOptions[axis.id] === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                title={opt.description}
                                onClick={() =>
                                  setSelectedOptions((prev) => ({
                                    ...prev,
                                    [axis.id]: opt.id,
                                  }))
                                }
                                className={`border px-2.5 py-1 text-xs font-medium transition ${
                                  active
                                    ? "border-[#111318] bg-[#111318] text-white"
                                    : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318] hover:bg-white"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right 5 Cols: Live Interactive Visual Scale */}
            <div className="lg:col-span-5">
              <CalibrationInstrument
                evaluatedClaims={evaluatedClaims}
                funnel={activeReport.funnel}
                activeClaimId={activeClaimId}
                onSelectClaim={(id) => {
                  setActiveClaimId(id);
                  setShowAllClaims(false);
                }}
                flippedCount={flippedCount}
              />
            </div>
          </section>

          {/* Compact Inline Highlighted Original Quote */}
          <AnnotatedSpecimen
            inputRaw={activeReport.inputRaw}
            evaluatedClaims={evaluatedClaims}
            activeClaimId={activeClaimId}
            onSelectClaim={(id) => {
              setActiveClaimId(id);
              setShowAllClaims(false);
            }}
          />

          {/* FOCUSED CLAIM EXPLORER (No more wall of text!) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#111318]">
                逐条核对（点左侧条目切换）
              </h2>
              <button
                type="button"
                onClick={() => setShowAllClaims((v) => !v)}
                className="text-xs font-medium text-[#4A5160] underline underline-offset-4 hover:text-[#111318]"
              >
                {showAllClaims ? "切回单条聚焦视图" : `展开全部 ${evaluatedClaims.length} 条`}
              </button>
            </div>

            {showAllClaims ? (
              <div className="space-y-4">
                {evaluatedClaims.map((item, idx) => renderClaimCard(item, idx))}
              </div>
            ) : (
              <div className="grid items-start gap-4 lg:grid-cols-12">
                {/* Left Selector Rail */}
                <div className="space-y-2 lg:col-span-4">
                  {evaluatedClaims.map((item, idx) => {
                    const meta = VERDICT_META[item.effectiveVerdict];
                    const isSelected = idx === activeClaimIndex;
                    return (
                      <button
                        key={item.claim.id}
                        type="button"
                        onClick={() => setActiveClaimId(item.claim.id)}
                        className={`w-full border p-3.5 text-left transition ${
                          isSelected
                            ? "border-[#111318] bg-[#FDFCF9] shadow-xs"
                            : "border-[#DAD6CB] bg-[#F6F5F0]/70 hover:border-[#111318]/50 hover:bg-[#FDFCF9]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: meta.hex }}
                            />
                            <span className="font-mono-tech text-xs font-bold text-[#111318]">
                              #{idx + 1}
                            </span>
                            <span
                              className="text-xs font-semibold"
                              style={{ color: meta.hex }}
                            >
                              {meta.label}
                            </span>
                          </div>
                          {item.flipped && (
                            <span className="bg-[#0052D9] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              已反转
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#4A5160]">
                          {item.claim.claimText}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Right Single Focused Card */}
                <div className="lg:col-span-8">
                  {evaluatedClaims[activeClaimIndex] &&
                    renderClaimCard(
                      evaluatedClaims[activeClaimIndex],
                      activeClaimIndex
                    )}
                </div>
              </div>
            )}
          </section>

          {/* COLLAPSIBLE SOURCES DRAWER BAR (Clean by default, expandable on demand) */}
          <section className="border border-[#DAD6CB] bg-[#FDFCF9]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-bold text-[#111318]">参考来源</span>
                <span className="text-[#4A5160]">
                  检索 {activeReport.funnel.totalScanned} 条 → 过滤{" "}
                  {activeReport.funnel.filteredNoise} 条 → 保留{" "}
                  <strong className="text-[#0052D9]">
                    {activeReport.funnel.retainedEvidence} 条
                  </strong>
                </span>
                {activeReport.funnel.hiddenGemsFound > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEvidenceFilter("gems");
                      setSourcesExpanded(true);
                    }}
                    className="bg-[#EDF3FE] px-2 py-0.5 font-semibold text-[#0052D9] hover:bg-[#0052D9] hover:text-white"
                  >
                    含 {activeReport.funnel.hiddenGemsFound} 条低赞好答
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSourcesExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#111318] hover:text-[#0052D9]"
              >
                <span>{sourcesExpanded ? "收起来源列表" : "展开全部来源"}</span>
                {sourcesExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>

            {sourcesExpanded && (
              <div className="border-t border-[#EAE7DE] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {activeReport.funnel.filterReasons.map((r, i) => (
                      <span
                        key={i}
                        className="border border-[#DAD6CB] bg-[#F6F5F0] px-2 py-0.5 text-[11px] text-[#7B8291]"
                      >
                        筛掉{r.label}：{r.count}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ["all", "全部"],
                        ["gems", `低赞好答 (${activeReport.funnel.hiddenGemsFound})`],
                        ["zhihu", "只看知乎"],
                        ["global", "只看站外"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEvidenceFilter(key)}
                        className={`border px-2.5 py-1 text-xs font-medium transition ${
                          evidenceFilter === key
                            ? "border-[#111318] bg-[#111318] text-white"
                            : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredEvidences.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#7B8291]">
                    当前筛选下没有内容
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {filteredEvidences.map((ev) => (
                      <div
                        key={ev.id}
                        className={`flex flex-col justify-between border p-3.5 ${
                          ev.isHiddenGem
                            ? "border-[#0052D9]/45 bg-[#EDF3FE]/25"
                            : "border-[#DAD6CB] bg-white"
                        }`}
                      >
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono-tech border px-1.5 py-0.5 text-[10.5px] font-bold ${
                                  ev.source === "zhihu"
                                    ? "border-[#0052D9]/30 bg-[#EDF3FE] text-[#0052D9]"
                                    : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160]"
                                }`}
                              >
                                {ev.id} · {ev.source === "zhihu" ? "知乎" : "站外"}
                              </span>
                              {ev.isHiddenGem && (
                                <span className="bg-[#0052D9] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  低赞好答
                                </span>
                              )}
                              {ev.verbatimVerified && (
                                <ShieldCheck className="h-3.5 w-3.5 text-[#0D7A5F]" />
                              )}
                            </div>
                            <span className="font-mono-tech text-[10.5px] text-[#7B8291]">
                              {ev.editDate || ""}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold leading-snug text-[#111318]">
                            {ev.title}
                          </h3>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4A5160]">
                            {ev.excerpt}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-[#EAE7DE] pt-2 text-xs">
                          <span className="text-[#7B8291]">
                            @{ev.authorName}
                            {ev.voteUpCount !== undefined
                              ? ` · ${ev.voteUpCount} 赞`
                              : ""}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setSelectedEvidence(ev)}
                              className="font-semibold text-[#4A5160] hover:text-[#111318]"
                            >
                              摘录
                            </button>
                            <a
                              href={ev.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-bold text-[#0052D9] hover:text-[#111318]"
                            >
                              原文 <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </main>
      )}

      {/* Subtle Footer */}
      <footer className="mx-auto mt-auto w-full max-w-[1160px] px-4 py-5 text-center text-[11px] text-[#7B8291] sm:px-6">
        {BRAND.fullTitle} · 所有知乎来源直连开放平台并保留原帖链接，结论仅作参考
      </footer>

      <EvidenceDrawer
        evidence={selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
      />
      <ExportMarkdownModal
        markdown={exportMarkdown}
        onClose={() => setExportMarkdown(null)}
      />
    </div>
  );
}
