"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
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
  SlidersHorizontal,
  Sparkles,
  Star,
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
  VerifyReport,
  VerifyStreamEvent,
} from "@/lib/types";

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
  queries?: { zhihu: string[]; global: string[] };
  evidenceCounts?: { zhihu: number; global: number; qa: number };
}

function defaultOptionsFromAxes(axes: FlipAxis[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const axis of axes) {
    res[axis.id] = axis.defaultOptionId || axis.options[0]?.id || "";
  }
  return res;
}

export function ZhiVerifyWorkbench({ presets }: { presets: PresetEntry[] }) {
  const [input, setInput] = useState(presets[0]?.inputPrompt || "");
  const [activeReport, setActiveReport] = useState<VerifyReport>(presets[0].report);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(() =>
    defaultOptionsFromAxes(presets[0].report.flipAxes)
  );
  const [activeClaimId, setActiveClaimId] = useState<string | null>(
    presets[0].report.claims[0]?.id || null
  );
  const [isVerifying, setIsVerifying] = useState(false);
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
  }, []);

  const loadPreset = (preset: PresetEntry) => {
    abortRef.current?.abort();
    setIsVerifying(false);
    setStreamProgress(null);
    setErrorMsg(null);
    setInput(preset.inputPrompt);
    setActiveReport(preset.report);
    setSelectedOptions(defaultOptionsFromAxes(preset.report.flipAxes));
    setActiveClaimId(preset.report.claims[0]?.id || null);
    setEvidenceFilter("all");
  };

  const focusClaim = (claimId: string) => {
    setActiveClaimId(claimId);
    const el = document.getElementById(`claim-card-${claimId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const runLiveVerify = async (rawText?: string, bypassCache = false) => {
    const queryText = (rawText ?? input).trim();
    if (queryText.length < 2) {
      setErrorMsg("请输入至少 2 个字的决策问题、宣传文案或知乎问题链接。");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setInput(queryText);
    setIsVerifying(true);
    setErrorMsg(null);
    setStreamProgress({
      stage: 1,
      message: "正在拆解待核验主张与反转条件…",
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
              ...(prev || { stage: 1, message: "已完成主张拆解" }),
              topicTitle: payload.topicTitle,
              claimsPreview: payload.claimsPreview,
              queries: payload.queries,
            }));
          } else if (payload.type === "evidence_ready") {
            setStreamProgress((prev) => ({
              ...(prev || { stage: 2, message: "双源证据已就绪" }),
              evidenceCounts: {
                zhihu: payload.zhihuCount,
                global: payload.globalCount,
                qa: payload.questionAnswersCount,
              },
            }));
          } else if (payload.type === "report") {
            setActiveReport(payload.report);
            setSelectedOptions(defaultOptionsFromAxes(payload.report.flipAxes));
            setActiveClaimId(payload.report.claims[0]?.id || null);
            setEvidenceFilter("all");
            setStreamProgress(null);
            refreshStatus();
          } else if (payload.type === "error") {
            setErrorMsg(payload.message);
            setStreamProgress(null);
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setErrorMsg((err as Error)?.message || "实时核验发生网络异常，请重试。");
      }
      setStreamProgress(null);
    } finally {
      setIsVerifying(false);
    }
  };

  const evaluatedClaims = useMemo(
    () =>
      activeReport.claims.map((claim) =>
        evaluateClaimWithConditions(claim, selectedOptions)
      ),
    [activeReport.claims, selectedOptions]
  );

  const flippedCount = useMemo(
    () => evaluatedClaims.filter((c) => c.flipped).length,
    [evaluatedClaims]
  );

  const isDefaultConditions = useMemo(
    () =>
      activeReport.flipAxes.every(
        (axis) =>
          selectedOptions[axis.id] ===
          (axis.defaultOptionId || axis.options[0]?.id)
      ),
    [activeReport.flipAxes, selectedOptions]
  );

  const filteredEvidences = useMemo(() => {
    const all = Object.values(activeReport.evidences);
    if (evidenceFilter === "zhihu") return all.filter((e) => e.source === "zhihu");
    if (evidenceFilter === "global") return all.filter((e) => e.source === "global");
    if (evidenceFilter === "gems") return all.filter((e) => e.isHiddenGem);
    return all;
  }, [activeReport.evidences, evidenceFilter]);

  const zhihuQuota = quotaState?.quotas.find((q) => q.apiId === "zhihu_search");
  const zhidaQuota = quotaState?.quotas.find((q) => q.apiId === "zhida_openai");

  const handleOAuthClick = () => {
    if (authState?.oauthConfigured) {
      window.location.href = "/api/auth/login";
    } else {
      setAuthTip(
        "知乎 OAuth App ID / Key 将于 12 月 5 日赛事建项后分配，填入后即可叠加「你关注的答主信任圈加权」。当前免登录即可完整实时核验。"
      );
      setTimeout(() => setAuthTip(null), 6000);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    refreshStatus();
  };

  const retentionRatio =
    activeReport.funnel.totalScanned > 0
      ? Math.round(
          (activeReport.funnel.retainedEvidence /
            activeReport.funnel.totalScanned) *
            100
        )
      : 0;

  return (
    <div className="min-h-screen pb-24">
      {/* Top Archival Ruler Tick Border (Cover-V2 DNA) */}
      <div className="ruler-ticks-top w-full border-b border-[#DAD6CB]/70 bg-[#FDFCF9]" />

      {/* Minimalist Editorial Instrument Header */}
      <header className="sticky top-0 z-30 border-b border-[#DAD6CB] bg-[#F6F5F0]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <GroundTruthMark size={30} className="text-[#111318]" />
            <div className="flex items-baseline gap-2.5">
              <span className="text-lg font-extrabold tracking-tight text-[#111318]">
                {BRAND.cnName}
              </span>
              <span className="font-mono-tech text-xs font-semibold tracking-[0.06em] text-[#0052D9]">
                {BRAND.enName}
              </span>
              <span className="hidden h-3.5 w-px bg-[#DAD6CB] sm:inline-block" />
              <span className="font-mono-tech hidden text-[11px] text-[#7B8291] sm:inline">
                知乎黑客松 S3 · 湾区共创季
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="font-mono-tech flex items-center gap-2 border border-[#DAD6CB] bg-[#FDFCF9] px-2.5 py-1 text-[11px] text-[#4A5160]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  quotaState?.live ? "bg-[#0D7A5F]" : "bg-[#B45309]"
                }`}
              />
              <span>{quotaState?.live ? "LIVE API" : "DEMO MODE"}</span>
              {zhihuQuota && (
                <span className="hidden border-l border-[#DAD6CB] pl-2 text-[#7B8291] md:inline">
                  搜知乎 {zhihuQuota.remainingQuota}
                </span>
              )}
              {zhidaQuota && (
                <span className="hidden border-l border-[#DAD6CB] pl-2 text-[#7B8291] md:inline">
                  直答 {zhidaQuota.remainingQuota}
                </span>
              )}
            </div>

            {authState?.authenticated && authState.user ? (
              <div className="flex items-center gap-2 border border-[#111318] bg-[#111318] px-3 py-1 text-[11px] text-white">
                <span className="font-semibold">{authState.user.fullname}</span>
                <span className="font-mono-tech text-white/60">
                  关注 {authState.user.followeeCount}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-white/70 hover:text-white"
                  title="退出知乎登录"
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
                <span>
                  {authState?.oauthConfigured ? "知乎 OAuth 登录" : "OAuth 信任圈"}
                </span>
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

      <main className="mx-auto max-w-[1240px] space-y-6 px-4 pt-6 sm:px-6">
        {/* BAND 1: Editorial Masthead + Input Console (Left 7) & Live Optical Calibration Instrument (Right 5) */}
        <section className="grid items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col justify-start gap-4 lg:col-span-7">
            {/* Editorial Headline */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-[#0052D9] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  AI × 知识与探索
                </span>
                <span className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#7B8291]">
                  REALITY PEER-REVIEW · TEAM GROUNDTRUTH
                </span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#111318] sm:text-[32px] sm:leading-[1.18]">
                {BRAND.tagline}
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-[#4A5160]">
                把全网任何纸面宣称（官网卖点、技术基准、职场攻略、热榜争议）送入知乎一线实测标尺——自动拆解主张、逐句标红打孔，拨动你的真实处境查看结论何时反转。
              </p>
            </div>

            {/* Target Specimen Input Console */}
            <div className="border border-[#111318]/20 bg-[#FDFCF9] p-4 sm:p-5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="claim-input"
                  className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.1em] text-[#4A5160]"
                >
                  INPUT SPECIMEN · 粘贴待核验文本 / 决策问题 / 知乎链接
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {presets.map((p) => {
                    const isSelected = activeReport.id === p.report.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => loadPreset(p)}
                        className={`font-mono-tech border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                          isSelected
                            ? "border-[#111318] bg-[#111318] text-white"
                            : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318] hover:text-[#111318]"
                        }`}
                      >
                        {p.tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <textarea
                id="claim-input"
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="贴入一段产品宣传、开源框架 Benchmark、招聘 JD，或直接输入一个待决策问题…"
                className="w-full resize-none border border-[#DAD6CB] bg-[#F6F5F0]/60 px-3.5 py-2.5 text-sm leading-relaxed text-[#111318] outline-none transition focus:border-[#0052D9] focus:bg-white"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono-tech text-[11px] text-[#7B8291]">
                  双源并发：全网口径 × 知乎一线实测 · 原文程序校验
                </span>
                <div className="flex items-center gap-2">
                  {activeReport.mode === "preset" && (
                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={() => runLiveVerify(activeReport.inputRaw, true)}
                      className="inline-flex items-center gap-1.5 border border-[#DAD6CB] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition hover:border-[#111318] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> 实时重跑
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={() => runLiveVerify(input, false)}
                    className="inline-flex items-center gap-2 bg-[#0052D9] px-5 py-2 text-xs font-bold tracking-wide text-white transition hover:bg-[#111318] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>双源取证中…</span>
                      </>
                    ) : (
                      <>
                        <Search className="h-3.5 w-3.5" />
                        <span>开始实证校准</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Live Zhihu Hot List Strip */}
              <div className="mt-3.5 border-t border-[#EAE7DE] pt-2.5">
                <div className="thin-scroll flex items-center gap-2 overflow-x-auto pb-1">
                  <span className="font-mono-tech inline-flex shrink-0 items-center gap-1 border border-[#CC2E28]/25 bg-[#FDEEEC] px-2 py-0.5 text-[10.5px] font-bold text-[#A8201B]">
                    <Flame className="h-3 w-3" /> 热榜直通
                  </span>
                  {hotLoading ? (
                    <span className="font-mono-tech text-[11px] text-[#7B8291]">
                      FETCHING ZHIHU HOT LIST…
                    </span>
                  ) : hotList.length > 0 ? (
                    hotList.slice(0, 8).map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={isVerifying}
                        onClick={() =>
                          runLiveVerify(`${item.title}\n参考母问题：${item.url}`, false)
                        }
                        title={item.summary || item.title}
                        className="shrink-0 border border-[#DAD6CB] bg-[#F6F5F0] px-2.5 py-0.5 text-[11px] text-[#4A5160] transition hover:border-[#0052D9] hover:bg-[#EDF3FE] hover:text-[#0052D9] disabled:opacity-50"
                      >
                        {item.title.length > 20
                          ? `${item.title.slice(0, 20)}…`
                          : item.title}
                      </button>
                    ))
                  ) : (
                    <span className="text-[11px] text-[#7B8291]">
                      可直接粘贴任意宣传文案或知乎问题链接开始核验
                    </span>
                  )}
                </div>
              </div>

              {errorMsg && (
                <div className="mt-3 flex items-start gap-2 border border-[#CC2E28]/30 bg-[#FDEEEC] px-3.5 py-2.5 text-xs text-[#A8201B]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {streamProgress && (
                <div className="mt-3 border border-[#0052D9]/30 bg-[#EDF3FE]/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0040AD]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span className="font-mono-tech">
                        STAGE 0{streamProgress.stage}/03
                      </span>
                      <span>{streamProgress.message}</span>
                    </div>
                    {streamProgress.evidenceCounts && (
                      <span className="font-mono-tech border border-[#0052D9]/25 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#0052D9]">
                        ZHIHU {streamProgress.evidenceCounts.zhihu} · GLOBAL{" "}
                        {streamProgress.evidenceCounts.global}
                      </span>
                    )}
                  </div>
                  {streamProgress.detail && (
                    <p className="mt-1 text-[11px] text-[#0040AD]/80">
                      {streamProgress.detail}
                    </p>
                  )}
                  {streamProgress.claimsPreview &&
                    streamProgress.claimsPreview.length > 0 && (
                      <div className="mt-2.5 grid gap-1.5 border-t border-[#0052D9]/20 pt-2.5 sm:grid-cols-2">
                        {streamProgress.claimsPreview.map((c, i) => (
                          <div
                            key={c.id}
                            className="border border-[#0052D9]/20 bg-white px-2.5 py-1.5 text-[11px] text-[#1D222B]"
                          >
                            <span className="font-mono-tech mr-1.5 font-bold text-[#0052D9]">
                              C{i + 1}
                            </span>
                            {c.claimText}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>

          {/* Right 5 Cols: Live Interactive Optical Calibration Instrument */}
          <div className="lg:col-span-5">
            <CalibrationInstrument
              evaluatedClaims={evaluatedClaims}
              funnel={activeReport.funnel}
              activeClaimId={activeClaimId}
              onSelectClaim={focusClaim}
              flippedCount={flippedCount}
            />
          </div>
        </section>

        {/* BAND 2: Executive Verdict + Inline Annotated Specimen */}
        <section className="space-y-4">
          <div className="border border-[#DAD6CB] bg-[#FDFCF9] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EAE7DE] pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-mono-tech inline-flex items-center gap-1 border px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${
                      activeReport.mode === "live"
                        ? "border-[#0D7A5F]/30 bg-[#EAF6F1] text-[#0A624C]"
                        : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160]"
                    }`}
                  >
                    {activeReport.mode === "live" ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        {activeReport.cached ? "LIVE CACHED" : "LIVE VERIFIED"}
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3 w-3 text-[#0052D9]" />
                        PRESET SPECIMEN · 0 配额秒开
                      </>
                    )}
                  </span>
                  {activeReport.latencyMs && (
                    <span className="font-mono-tech text-[11px] text-[#7B8291]">
                      {(activeReport.latencyMs / 1000).toFixed(1)}s
                    </span>
                  )}
                  <span className="font-mono-tech text-[11px] text-[#7B8291]">
                    DOC #{activeReport.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}
                  </span>
                </div>
                <h2 className="text-xl font-extrabold tracking-tight text-[#111318]">
                  {activeReport.topicTitle}
                </h2>
              </div>

              <button
                type="button"
                onClick={() =>
                  setExportMarkdown(
                    buildZhihuReviewMarkdown(activeReport, selectedOptions)
                  )
                }
                className="inline-flex items-center gap-1.5 border border-[#111318] bg-[#FDFCF9] px-3.5 py-1.5 text-xs font-semibold text-[#111318] transition hover:bg-[#111318] hover:text-white"
              >
                <FileDown className="h-3.5 w-3.5" /> 导出知乎复盘
              </button>
            </div>

            <div className="mt-4 border-l-2 border-[#0052D9] pl-4">
              <div className="font-mono-tech mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0052D9]">
                PEER-REVIEW SUMMARY · 一句话总判断
              </div>
              <p className="text-sm leading-relaxed text-[#1D222B]">
                {activeReport.executiveVerdict}
              </p>
            </div>

            {activeReport.quotaNotice && (
              <div className="mt-3 border border-[#B45309]/30 bg-[#FDF4E6] px-3 py-2 text-xs text-[#92400E]">
                {activeReport.quotaNotice}
              </div>
            )}
          </div>

          <AnnotatedSpecimen
            inputRaw={activeReport.inputRaw}
            evaluatedClaims={evaluatedClaims}
            activeClaimId={activeClaimId}
            onSelectClaim={focusClaim}
          />
        </section>

        {/* BAND 3: Precision Flip-Condition Control Deck (Braun / Studio Toggle Bank) */}
        {activeReport.flipAxes.length > 0 && (
          <section className="border border-[#111318]/20 bg-[#EFEDE6] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CB] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#0052D9]" />
                  <span className="font-mono-tech text-xs font-bold uppercase tracking-[0.12em] text-[#111318]">
                    FLIP-CONDITION SIMULATOR · 0ms 结论反转校准台
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4A5160]">
                  切换你自己的真实约束条件——上方光学标尺节点、原文标红与下方评审结论将同步实时翻转。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono-tech border px-2.5 py-1 text-[11px] font-bold ${
                    flippedCount > 0
                      ? "border-[#0052D9] bg-[#0052D9] text-white"
                      : "border-[#DAD6CB] bg-[#FDFCF9] text-[#4A5160]"
                  }`}
                >
                  {flippedCount > 0
                    ? `已触发 ${flippedCount} 项结论反转`
                    : "选择不同处境测试反转边界"}
                </span>
                {!isDefaultConditions && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedOptions(
                        defaultOptionsFromAxes(activeReport.flipAxes)
                      )
                    }
                    className="inline-flex items-center gap-1 border border-[#DAD6CB] bg-[#FDFCF9] px-2.5 py-1 text-[11px] font-semibold text-[#4A5160] hover:border-[#111318] hover:text-[#111318]"
                  >
                    <RotateCcw className="h-3 w-3" /> 重置
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {activeReport.flipAxes.map((axis, axisIdx) => (
                <div
                  key={axis.id}
                  className="border border-[#DAD6CB] bg-[#FDFCF9] p-3.5"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#111318]">
                      {axis.label}
                    </span>
                    <span className="font-mono-tech text-[10px] text-[#7B8291]">
                      AXIS 0{axisIdx + 1}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {axis.options.map((opt) => {
                      const active = selectedOptions[axis.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedOptions((prev) => ({
                              ...prev,
                              [axis.id]: opt.id,
                            }))
                          }
                          className={`w-full border px-3 py-2 text-left transition ${
                            active
                              ? "border-[#111318] bg-[#111318] text-white"
                              : "border-[#DAD6CB] bg-[#F6F5F0]/60 text-[#1D222B] hover:border-[#111318] hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span>{opt.label}</span>
                            <span
                              className={`h-2 w-2 shrink-0 ${
                                active ? "bg-[#3B82F6]" : "border border-[#BDB8AA]"
                              }`}
                            />
                          </div>
                          {opt.description && (
                            <p
                              className={`mt-0.5 text-[11px] leading-snug ${
                                active ? "text-white/75" : "text-[#7B8291]"
                              }`}
                            >
                              {opt.description}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* BAND 4: Editorial Peer-Review Ledger (Claim-by-Claim Dossier) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#111318] pb-2">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-base font-extrabold tracking-tight text-[#111318]">
                逐条宣称同行评审对账单
              </h2>
              <span className="font-mono-tech text-xs text-[#7B8291]">
                PEER-REVIEW LEDGER · {evaluatedClaims.length} CLAIMS
              </span>
            </div>
            <span className="text-xs text-[#7B8291]">
              点击任意证据编号 [Z1] 可打开原文摘录、评论区纠偏并直达知乎原回答
            </span>
          </div>

          <div className="space-y-4">
            {evaluatedClaims.map(
              (
                { claim, effectiveVerdict, axisScore, flipped, activeOverride },
                idx
              ) => {
                const meta = VERDICT_META[effectiveVerdict];
                const baseMeta = VERDICT_META[claim.verdict];
                const isFocused = activeClaimId === claim.id;
                const triggerEvidence = activeOverride?.triggerEvidenceId
                  ? activeReport.evidences[activeOverride.triggerEvidenceId]
                  : null;

                return (
                  <article
                    key={claim.id}
                    id={`claim-card-${claim.id}`}
                    onClick={() => setActiveClaimId(claim.id)}
                    className={`border bg-[#FDFCF9] transition ${
                      isFocused
                        ? "border-[#111318]"
                        : "border-[#DAD6CB] hover:border-[#BDB8AA]"
                    }`}
                  >
                    {/* Card Header Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE7DE] bg-[#F6F5F0]/70 px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono-tech bg-[#111318] px-2 py-0.5 text-xs font-bold text-white">
                          C{idx + 1}
                        </span>
                        <span
                          className={`font-mono-tech border px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.label} · {formatAxisScore(axisScore)}
                        </span>
                        {flipped && (
                          <span className="font-mono-tech bg-[#0052D9] px-2 py-0.5 text-[10.5px] font-bold text-white">
                            ⇄ 条件反转：{baseMeta.short} → {meta.short}
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#7B8291]">
                        {meta.enCode} · 置信度{" "}
                        {claim.confidence === "high"
                          ? "HIGH"
                          : claim.confidence === "low"
                          ? "LOW"
                          : "MED"}
                      </span>
                    </div>

                    {/* Claim Statement */}
                    <div className="px-5 pt-4">
                      <h3 className="text-base font-bold leading-snug text-[#111318]">
                        「{claim.claimText}」
                      </h3>
                    </div>

                    {/* Side-by-Side Swiss Grid: Global Claim vs Zhihu GroundTruth */}
                    <div className="mt-4 grid border-y border-[#EAE7DE] md:grid-cols-2 md:divide-x md:divide-[#EAE7DE]">
                      <div className="p-5">
                        <div className="font-mono-tech mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8291]">
                          GLOBAL CLAIM · 全网主流 / 官方宣称
                        </div>
                        <p className="text-sm leading-relaxed text-[#4A5160]">
                          {claim.globalStance}
                        </p>
                      </div>
                      <div className="bg-[#EDF3FE]/25 p-5">
                        <div className="font-mono-tech mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0052D9]">
                          ZHIHU GROUNDTRUTH · 知乎一线实测证伪
                        </div>
                        <p className="text-sm leading-relaxed text-[#111318]">
                          {claim.zhihuReality}
                        </p>
                      </div>
                    </div>

                    {/* Key Nuance / Active Flip Banner */}
                    <div
                      className={`px-5 py-3 text-xs leading-relaxed ${
                        flipped
                          ? "border-b border-[#0052D9]/25 bg-[#EDF3FE] text-[#003A9C]"
                          : "border-b border-[#EAE7DE] bg-[#F6F5F0]/50 text-[#4A5160]"
                      }`}
                    >
                      <span className="font-mono-tech mr-2 font-bold uppercase">
                        {flipped ? "FLIP TRIGGERED · 当前处境触发反转:" : "BOUNDARY · 关键分水岭:"}
                      </span>
                      <span className="font-medium text-[#111318]">
                        {activeOverride?.overrideNote || claim.keyNuance}
                      </span>
                      {flipped && triggerEvidence && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEvidence(triggerEvidence);
                          }}
                          className="ml-2 inline-flex items-center gap-0.5 font-semibold text-[#0052D9] underline underline-offset-4 hover:text-[#111318]"
                        >
                          查触发原文 [{triggerEvidence.id} · @{triggerEvidence.authorName}]
                        </button>
                      )}
                    </div>

                    {/* Evidence Citations Rail */}
                    <div className="flex flex-wrap items-center gap-2 px-5 py-3">
                      <span className="font-mono-tech text-[10.5px] font-semibold uppercase tracking-wider text-[#7B8291]">
                        EVIDENCE:
                      </span>
                      {claim.evidenceIds.map((evId) => {
                        const ev = activeReport.evidences[evId];
                        if (!ev) return null;
                        return (
                          <button
                            key={evId}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEvidence(ev);
                            }}
                            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition ${
                              ev.source === "zhihu"
                                ? "border-[#0052D9]/30 bg-white text-[#111318] hover:border-[#0052D9] hover:bg-[#EDF3FE]"
                                : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160] hover:border-[#111318]"
                            }`}
                          >
                            <span
                              className={`font-mono-tech font-bold ${
                                ev.source === "zhihu"
                                  ? "text-[#0052D9]"
                                  : "text-[#4A5160]"
                              }`}
                            >
                              [{ev.id}]
                            </span>
                            <span className="max-w-[140px] truncate">
                              @{ev.authorName}
                            </span>
                            {ev.voteUpCount !== undefined && (
                              <span className="font-mono-tech text-[10.5px] text-[#7B8291]">
                                {ev.voteUpCount}赞
                              </span>
                            )}
                            {ev.isHiddenGem && (
                              <span className="font-mono-tech bg-[#0052D9] px-1 py-0.2 text-[9.5px] font-bold text-white">
                                遗珠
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
              }
            )}
          </div>
        </section>

        {/* BAND 5: Signal-to-Noise Audit Bar & Verbatim Evidence Archive */}
        <section className="border border-[#DAD6CB] bg-[#FDFCF9] p-5">
          <div className="mb-5 border-b border-[#EAE7DE] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8291]">
                  SIGNAL-TO-NOISE AUDIT & VERBATIM ARCHIVE
                </div>
                <h2 className="mt-0.5 text-base font-extrabold text-[#111318]">
                  信噪比审计漏斗与可溯源证据库
                </h2>
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["all", "全部实证"],
                    ["gems", `沧海遗珠 (${activeReport.funnel.hiddenGemsFound})`],
                    ["zhihu", "仅看知乎"],
                    ["global", "仅看站外"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEvidenceFilter(key)}
                    className={`font-mono-tech border px-3 py-1 text-[11px] font-semibold transition ${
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

            {/* Proportional Signal-to-Noise Bar */}
            <div className="mt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px]">
                <span className="text-[#4A5160]">
                  原始双源召回 <strong>{activeReport.funnel.totalScanned}</strong>
                  （知乎 {activeReport.funnel.zhihuRawCount} / 站外{" "}
                  {activeReport.funnel.globalRawCount}）
                </span>
                <span className="text-[#0052D9]">
                  硬核留存率 {retentionRatio}%（保留{" "}
                  {activeReport.funnel.retainedEvidence} · 滤除{" "}
                  {activeReport.funnel.filteredNoise}）
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden bg-[#E6E3DA]">
                <div
                  className="bg-[#0052D9] transition-all duration-500"
                  style={{ width: `${Math.max(8, retentionRatio)}%` }}
                />
              </div>
              {activeReport.funnel.filterReasons.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {activeReport.funnel.filterReasons.map((r, i) => (
                    <span
                      key={i}
                      className="font-mono-tech border border-[#DAD6CB] bg-[#F6F5F0] px-2 py-0.5 text-[10.5px] text-[#7B8291]"
                    >
                      {r.label} -{r.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {filteredEvidences.length === 0 ? (
            <div className="border border-dashed border-[#DAD6CB] py-10 text-center text-xs text-[#7B8291]">
              当前筛选条件下暂无证据项
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredEvidences.map((ev) => (
                <div
                  key={ev.id}
                  className={`flex flex-col justify-between border p-4 transition ${
                    ev.isHiddenGem
                      ? "border-[#0052D9]/45 bg-[#EDF3FE]/25"
                      : "border-[#DAD6CB] bg-white"
                  }`}
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-mono-tech border px-1.5 py-0.5 text-[10px] font-bold ${
                            ev.source === "zhihu"
                              ? "border-[#0052D9]/30 bg-[#EDF3FE] text-[#0052D9]"
                              : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160]"
                          }`}
                        >
                          {ev.id} · {ev.source === "zhihu" ? "知乎" : "站外"}
                        </span>
                        {ev.isHiddenGem && (
                          <span className="font-mono-tech bg-[#0052D9] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            沧海遗珠
                          </span>
                        )}
                        {ev.verbatimVerified && (
                          <span className="font-mono-tech inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0D7A5F]">
                            <ShieldCheck className="h-3 w-3" /> 原文校验
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tech text-[10.5px] text-[#7B8291]">
                        {ev.editDate || ""}
                        {ev.authorityLevel ? ` · L${ev.authorityLevel}` : ""}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold leading-snug text-[#111318]">
                      {ev.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#4A5160]">
                      {ev.excerpt}
                    </p>

                    {ev.isHiddenGem && ev.hiddenGemReason && (
                      <p className="mt-2 border-l-2 border-[#0052D9] bg-[#EDF3FE]/60 px-2.5 py-1 text-[11px] text-[#003A9C]">
                        打捞理由：{ev.hiddenGemReason}
                      </p>
                    )}

                    {ev.commentCounterpoint && (
                      <p className="mt-2 border-l-2 border-[#B45309] bg-[#FDF4E6] px-2.5 py-1 text-[11px] text-[#78350F]">
                        评论区补刀：{ev.commentCounterpoint}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#EAE7DE] pt-2.5 text-xs">
                    <span className="font-mono-tech text-[11px] text-[#7B8291]">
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
                        详情
                      </button>
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-bold text-[#0052D9] hover:text-[#111318]"
                      >
                        直达原文 <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Minimal Editorial Colophon Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DAD6CB] pt-4 text-[11px] text-[#7B8291]">
          <div className="font-mono-tech">
            {BRAND.fullTitle} · TEAM GROUNDTRUTH · ZHIHU HACKATHON S3
          </div>
          <div>
            所有知乎卡片均直连知乎开放平台接口并保留官方溯源链接，AI 结论仅作决策辅助，不替代原始全文。
          </div>
        </footer>
      </main>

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
