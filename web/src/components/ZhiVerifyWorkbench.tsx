"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileDown,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Train,
} from "lucide-react";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { ExportMarkdownModal } from "@/components/ExportMarkdownModal";
import { GroundTruthMark } from "@/components/GroundTruthMark";
import { HotTopicsBar } from "@/components/HotTopicsBar";
import {
  SourceChipWithHover,
  SourceRowWithHover,
} from "@/components/SourceHoverCard";
import { VerdictGauge } from "@/components/VerdictGauge";
import { ZhihuEmbedDemo } from "@/components/ZhihuEmbedDemo";
import {
  BRAND,
  buildZhihuReviewMarkdown,
  evaluateClaimWithConditions,
  VERDICT_META,
} from "@/lib/verdict";
import { fetchReportFlips, runProgressiveVerify } from "@/lib/verify-client";
import type {
  EvidenceItem,
  FlipAxis,
  HotListItem,
  PresetEntry,
  QuotaItem,
  VerifyReport,
} from "@/lib/types";

type AppTab = "standalone" | "zhihu_embed";
type StandaloneView = "home" | "loading" | "result";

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

function defaultOptionsFromAxes(axes: FlipAxis[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const axis of axes) {
    res[axis.id] = axis.defaultOptionId || axis.options[0]?.id || "";
  }
  return res;
}

function presetIcon(id: string) {
  if (id.includes("sglang")) return <Cpu className="h-4 w-4 text-[#0066FF]" />;
  if (id.includes("commute"))
    return <Train className="h-4 w-4 text-[#0066FF]" />;
  return <ShoppingBag className="h-4 w-4 text-[#0066FF]" />;
}

export function ZhiVerifyWorkbench({ presets }: { presets: PresetEntry[] }) {
  const [appTab, setAppTab] = useState<AppTab>("standalone");
  const [viewMode, setViewMode] = useState<StandaloneView>("home");

  const [input, setInput] = useState("");
  const [activeReport, setActiveReport] = useState<VerifyReport | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(
    {}
  );
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [sourcesExpanded, setSourcesExpanded] = useState(false);

  const [loadingHint, setLoadingHint] = useState("正在查知乎一线实测…");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [flipsStatus, setFlipsStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [flipsErrorMsg, setFlipsErrorMsg] = useState<string | null>(null);

  const [hotList, setHotList] = useState<HotListItem[]>([]);
  const [quotaState, setQuotaState] = useState<QuotaState | null>(null);
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [authTip, setAuthTip] = useState<string | null>(null);

  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceItem | null>(
    null
  );
  const [exportMarkdown, setExportMarkdown] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const homeInputRef = useRef<HTMLTextAreaElement | null>(null);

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
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "zhihu") {
      setAppTab("zhihu_embed");
    }
    const demoId = params.get("demo");
    if (demoId) {
      const matched = presets.find((p) => p.id === demoId);
      if (matched) openPreset(matched);
    }
    const authParam = params.get("auth");
    if (authParam) {
      if (authParam === "ok") {
        setAuthTip("知乎账号已登录，参考出处中将自动标出你已关注的答主。");
      } else if (authParam !== "unconfigured") {
        setAuthTip("知乎登录未完成或授权已过期，你仍可免登录直接核验。");
      }
      setTimeout(() => setAuthTip(null), 5000);
      params.delete("auth");
      const cleanUrl = `${window.location.pathname}${
        params.toString() ? `?${params.toString()}` : ""
      }`;
      window.history.replaceState({}, "", cleanUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goHome = () => {
    abortRef.current?.abort();
    setErrorMsg(null);
    setFlipsStatus("idle");
    setFlipsErrorMsg(null);
    setAppTab("standalone");
    setViewMode("home");
  };

  const openPreset = (preset: PresetEntry) => {
    abortRef.current?.abort();
    setErrorMsg(null);
    setFlipsStatus("ready");
    setFlipsErrorMsg(null);
    setInput(preset.inputPrompt);
    setActiveReport(preset.report);
    setSelectedOptions(defaultOptionsFromAxes(preset.report.flipAxes));
    setActiveClaimId(preset.report.claims[0]?.id || null);
    setSourcesExpanded(false);
    setAppTab("standalone");
    setViewMode("result");
  };

  const retryFlipsOnly = async () => {
    if (!activeReport || flipsStatus === "loading") return;
    setFlipsStatus("loading");
    setFlipsErrorMsg(null);
    try {
      const complete = await fetchReportFlips(activeReport, { scope: "full" });
      setActiveReport(complete);
      setSelectedOptions(defaultOptionsFromAxes(complete.flipAxes));
      setFlipsStatus("ready");
      refreshStatus();
    } catch (err) {
      setFlipsStatus("error");
      setFlipsErrorMsg(
        (err as Error)?.message || "提炼前提反转维度失败，请稍后重试"
      );
    }
  };

  const runLiveVerify = async (rawText?: string, bypassCache = false) => {
    const queryText = (rawText ?? input).trim();
    if (queryText.length < 2) {
      setErrorMsg("请先粘贴一段想核对的话，或输入一个问题。");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setInput(queryText);
    setErrorMsg(null);
    setFlipsStatus("idle");
    setFlipsErrorMsg(null);
    setAppTab("standalone");
    setViewMode("loading");
    setLoadingHint("正在拆解核心说法与反例检索词…");

    let baseShown = false;

    try {
      await runProgressiveVerify({
        input: queryText,
        scope: "full",
        bypassCache,
        signal: controller.signal,
        onProgress: (hint) => setLoadingHint(hint),
        onBaseReport: (report, pendingFlips) => {
          baseShown = true;
          setActiveReport(report);
          setSelectedOptions(defaultOptionsFromAxes(report.flipAxes));
          setActiveClaimId(report.claims[0]?.id || null);
          setSourcesExpanded(false);
          setFlipsStatus(pendingFlips ? "loading" : "ready");
          setFlipsErrorMsg(null);
          setViewMode("result");
          refreshStatus();
        },
        onFlipsReady: (completeReport) => {
          setActiveReport(completeReport);
          setSelectedOptions(defaultOptionsFromAxes(completeReport.flipAxes));
          setFlipsStatus("ready");
          setFlipsErrorMsg(null);
          refreshStatus();
        },
        onFlipsError: (msg) => {
          setFlipsStatus("error");
          setFlipsErrorMsg(msg);
        },
      });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setErrorMsg((err as Error)?.message || "网络开了点小差，请再试一次。");
        if (!baseShown) {
          setViewMode(activeReport ? "result" : "home");
        }
      }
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

  const isDefaultConditions = useMemo(() => {
    if (!activeReport) return true;
    return activeReport.flipAxes.every(
      (axis) =>
        selectedOptions[axis.id] ===
        (axis.defaultOptionId || axis.options[0]?.id)
    );
  }, [activeReport, selectedOptions]);

  const activeClaimIndex = useMemo(() => {
    const idx = evaluatedClaims.findIndex((c) => c.claim.id === activeClaimId);
    return idx >= 0 ? idx : 0;
  }, [evaluatedClaims, activeClaimId]);

  const activeItem = evaluatedClaims[activeClaimIndex];

  const handleOAuthClick = () => {
    if (authState?.oauthConfigured) {
      window.location.href = "/api/auth/login";
    } else {
      setAuthTip(
        "知乎 OAuth 登录将在正式域名上线后启用（届时可标出你关注的答主）。当前免登录即可完整使用全部实时核验功能。"
      );
      setTimeout(() => setAuthTip(null), 5000);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    refreshStatus();
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Apple-style Translucent Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-[#F5F5F7]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Clean Brand */}
          <button
            type="button"
            onClick={goHome}
            className="flex items-center gap-2 text-left"
          >
            <GroundTruthMark size={26} className="text-[#1D1D1F]" />
            <span className="text-[15px] font-bold tracking-tight text-[#1D1D1F]">
              {BRAND.cnName}
            </span>
          </button>

          {/* Center: Apple Segmented Control (Standalone vs Native Zhihu Integration) */}
          <nav
            aria-label="视图切换"
            className="flex items-center rounded-full bg-black/[0.06] p-1 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => setAppTab("standalone")}
              className={`rounded-full px-4 py-1.5 transition ${
                appTab === "standalone"
                  ? "bg-white text-[#1D1D1F] shadow-xs"
                  : "text-[#6E6E73] hover:text-[#1D1D1F]"
              }`}
            >
              独立核验
            </button>
            <button
              type="button"
              onClick={() => setAppTab("zhihu_embed")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition ${
                appTab === "zhihu_embed"
                  ? "bg-white text-[#0066FF] shadow-xs"
                  : "text-[#6E6E73] hover:text-[#1D1D1F]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>知乎刷回答实景</span>
            </button>
          </nav>

          {/* Right: Quiet Auth Pill */}
          <div className="flex items-center gap-2">
            {authState?.authenticated && authState.user ? (
              <div className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#1D1D1F] ring-1 ring-black/[0.06]">
                <span>{authState.user.fullname}</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-[#86868B] hover:text-[#1D1D1F]"
                  title="退出登录"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOAuthClick}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06] transition hover:ring-black/[0.14]"
              >
                <LogIn className="h-3.5 w-3.5 text-[#0066FF]" />
                <span className="hidden sm:inline">知乎登录</span>
              </button>
            )}
          </div>
        </div>
        {authTip && (
          <div className="border-t border-[#0066FF]/15 bg-[#EFF6FF] px-4 py-2 text-center text-xs text-[#0052CC]">
            {authTip}
          </div>
        )}
      </header>

      {/* ============================================================
          TAB 2: SEAMLESS ZHIHU ANSWER READING INTEGRATION
         ============================================================ */}
      {appTab === "zhihu_embed" && (
        <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 sm:px-6">
          <ZhihuEmbedDemo
            presets={presets}
            onSelectEvidence={(ev) => setSelectedEvidence(ev)}
          />
        </main>
      )}

      {/* ============================================================
          TAB 1A: APPLE-MINIMAL HOME (Zero friction, 1 focal task)
         ============================================================ */}
      {appTab === "standalone" && viewMode === "home" && (
        <main className="mx-auto flex w-full max-w-[740px] flex-1 flex-col justify-center px-4 py-14 sm:px-6">
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[44px] sm:leading-[1.12]">
              {BRAND.tagline}
            </h1>
            <p className="mx-auto mt-3.5 max-w-md text-[15px] text-[#6E6E73]">
              {BRAND.subtitle}
            </p>
          </div>

          {/* Apple-clean Floating Input Pill Card */}
          <div className="apple-surface mt-9 rounded-[28px] p-3 sm:p-4">
            <textarea
              ref={homeInputRef}
              rows={3}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  runLiveVerify(input, false);
                }
              }}
              placeholder="把网上的宣传语、产品卖点或知乎链接贴在这里…"
              className="w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed text-[#1D1D1F] placeholder:text-[#A1A1A6] outline-none"
            />
            <div className="mt-1 flex items-center justify-between px-2 pt-2">
              <button
                type="button"
                onClick={() => setAppTab("zhihu_embed")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 py-1.5 text-xs font-medium text-[#6E6E73] transition hover:bg-[#EFF6FF] hover:text-[#0066FF]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>试试在知乎刷回答时直接唤起</span>
              </button>

              <button
                type="button"
                onClick={() => runLiveVerify(input, false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0066FF] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#0052CC]"
              >
                <span>验一验</span>
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-[#BE123C]">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 3 Ultra-Clean Example Cards */}
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openPreset(p)}
                className="group flex flex-col justify-between rounded-[20px] bg-white/85 p-4 text-left ring-1 ring-black/[0.05] transition hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)]"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF6FF]">
                    {presetIcon(p.id)}
                  </span>
                  <span className="text-[11px] text-[#86868B]">{p.tag}</span>
                </div>
                <div className="text-sm font-semibold leading-snug text-[#1D1D1F] group-hover:text-[#0066FF]">
                  {p.shortQuestion}
                </div>
              </button>
            ))}
          </div>

          {/* Auto-Rotating + Manual Shuffle Hot Topics with Hover Preview */}
          <HotTopicsBar
            items={hotList}
            onVerify={(item) =>
              runLiveVerify(`${item.title}\n参考问题：${item.url}`, false)
            }
            onFillInput={(item) => {
              setInput(`${item.title}\n参考问题：${item.url}`);
              setErrorMsg(null);
              homeInputRef.current?.focus();
            }}
          />
        </main>
      )}

      {/* ============================================================
          TAB 1B: CALM LOADING (Zero process clutter)
         ============================================================ */}
      {appTab === "standalone" && viewMode === "loading" && (
        <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center px-4 text-center">
          <div className="relative flex h-16 w-16 items-center justify-center">
            <span className="animate-gentle-pulse absolute inset-0 rounded-full bg-[#0066FF]/20" />
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-black/[0.06]">
              <GroundTruthMark size={24} className="text-[#0066FF]" />
            </div>
          </div>
          <p className="mt-5 text-base font-semibold text-[#1D1D1F]">
            {loadingHint}
          </p>
          <p className="mt-1.5 line-clamp-2 max-w-sm text-xs text-[#86868B]">
            {input}
          </p>
          <button
            type="button"
            onClick={goHome}
            className="mt-6 text-xs text-[#86868B] hover:text-[#1D1D1F]"
          >
            取消
          </button>
        </main>
      )}

      {/* ============================================================
          TAB 1C: CALM VISUAL-FIRST RESULT (No text wall)
         ============================================================ */}
      {appTab === "standalone" && viewMode === "result" && activeReport && (
        <main className="mx-auto w-full max-w-[920px] flex-1 space-y-5 px-4 py-7 sm:px-6">
          {/* Quiet Sub-bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={goHome}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#6E6E73] ring-1 ring-black/[0.06] transition hover:text-[#1D1D1F]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> 换一个话题
            </button>

            <div className="flex items-center gap-2">
              {activeReport.mode === "preset" && (
                <button
                  type="button"
                  onClick={() => runLiveVerify(activeReport.inputRaw, true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#0066FF] transition hover:bg-[#0066FF] hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> 用实时接口重跑
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setExportMarkdown(
                    buildZhihuReviewMarkdown(activeReport, selectedOptions)
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] ring-1 ring-black/[0.06] transition hover:ring-black/[0.16]"
              >
                <FileDown className="h-3.5 w-3.5" /> 复制复盘
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-[#FFF1F2] px-4 py-3 text-xs text-[#BE123C]">
              {errorMsg}
            </div>
          )}

          {activeReport.quotaNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] ring-1 ring-[#F59E0B]/25">
              <span>{activeReport.quotaNotice}</span>
              <button
                type="button"
                onClick={() => runLiveVerify(activeReport.inputRaw, true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 font-semibold text-[#B45309] shadow-xs ring-1 ring-[#F59E0B]/30 transition hover:bg-[#FEF3C7]"
              >
                <RefreshCw className="h-3 w-3" /> 重新整理
              </button>
            </div>
          )}

          {/* HERO VERDICT CARD: One-Sentence Verdict Headline + Gauge + Interactive Condition Pills */}
          <section className="apple-surface rounded-[28px] p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#86868B]">
              {activeReport.mode === "live" ? (
                <span className="inline-flex items-center gap-1 text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> 知乎实时核验
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#0066FF]">
                  <Sparkles className="h-3.5 w-3.5" /> 示例体验
                </span>
              )}
              <span>·</span>
              <span className="truncate">
                核验话题：{activeReport.topicTitle}
              </span>
            </div>

            <h1 className="mt-2.5 text-2xl font-bold leading-snug tracking-[-0.02em] text-[#1D1D1F] sm:text-[28px]">
              {activeReport.verdictHeadline || activeReport.topicTitle}
            </h1>

            {/* Animated Red-Amber-Green Gauge */}
            <div className="mt-6">
              <VerdictGauge
                evaluatedClaims={evaluatedClaims}
                flippedCount={flippedCount}
                baseOverallVerdict={activeReport.overallVerdict}
              />
            </div>

            {/* Single Clean Summary Paragraph */}
            <p className="mt-5 text-[15px] leading-relaxed text-[#424245]">
              {activeReport.executiveVerdict}
            </p>

            {/* Interactive Condition Pills (Progressive Stage 4 or Preset) */}
            {flipsStatus === "loading" && activeReport.flipAxes.length === 0 && (
              <div className="mt-6 flex items-center gap-2.5 rounded-2xl bg-[#F5F5F7] px-4 py-3.5 text-xs text-[#6E6E73]">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#0066FF]" />
                <span>正在从知乎实测中提炼你的专属前提反转维度…</span>
              </div>
            )}

            {flipsStatus === "error" && activeReport.flipAxes.length === 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F5F7] px-4 py-3 text-xs text-[#6E6E73]">
                <span>{flipsErrorMsg || "暂未加载前提反转维度"}</span>
                <button
                  type="button"
                  onClick={retryFlipsOnly}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-medium text-[#0066FF] shadow-xs ring-1 ring-black/[0.06] transition hover:bg-[#EFF6FF]"
                >
                  <RefreshCw className="h-3 w-3" /> 重试提炼前提
                </button>
              </div>
            )}

            {activeReport.flipAxes.length > 0 && (
              <div className="mt-6 rounded-2xl bg-[#F5F5F7] p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1D1D1F]">
                    按你的情况点一点，看结论会不会反转
                  </span>
                  {!isDefaultConditions && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedOptions(
                          defaultOptionsFromAxes(activeReport.flipAxes)
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0066FF]"
                    >
                      <RotateCcw className="h-3 w-3" /> 恢复默认
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {activeReport.flipAxes.map((axis) => (
                    <div
                      key={axis.id}
                      className="flex flex-wrap items-center gap-2 text-xs"
                    >
                      <span className="w-24 shrink-0 text-[#6E6E73]">
                        {axis.label}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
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
                              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                active
                                  ? "bg-[#1D1D1F] text-white shadow-xs"
                                  : "bg-white text-[#424245] ring-1 ring-black/[0.06] hover:text-[#1D1D1F]"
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
          </section>

          {/* VISUAL CLAIM CARDS + FOCUSED DETAIL (Low text density) */}
          <section className="space-y-3">
            {/* Horizontal Claim Selector Pills (only show selector bar when >= 2 claims) */}
            {evaluatedClaims.length > 1 && (
              <div
                className={`grid gap-3 ${
                  evaluatedClaims.length === 2
                    ? "sm:grid-cols-2"
                    : "sm:grid-cols-3"
                }`}
              >
                {evaluatedClaims.map((item, idx) => {
                  const meta = VERDICT_META[item.effectiveVerdict];
                  const isSelected = idx === activeClaimIndex;
                  return (
                    <button
                      key={item.claim.id}
                      type="button"
                      onClick={() => setActiveClaimId(item.claim.id)}
                      className={`flex flex-col justify-between rounded-[20px] p-4 text-left transition ${
                        isSelected
                          ? "bg-white shadow-[0_6px_24px_rgba(0,0,0,0.06)] ring-2 ring-[#1D1D1F]"
                          : "bg-white/75 ring-1 ring-black/[0.05] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: meta.hex }}
                          />
                          {meta.label}
                        </span>
                        {item.flipped && (
                          <span className="text-[11px] font-semibold text-[#0066FF]">
                            已反转
                          </span>
                        )}
                      </div>
                      <p className="mt-2.5 line-clamp-2 text-xs font-semibold leading-relaxed text-[#1D1D1F]">
                        {item.claim.claimText}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Single Active Claim Detail Card */}
            {activeItem && (
              <div className="apple-surface rounded-[24px] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#1D1D1F]">
                    「{activeItem.claim.claimText}」
                  </h2>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      VERDICT_META[activeItem.effectiveVerdict].pillClass
                    }`}
                  >
                    {VERDICT_META[activeItem.effectiveVerdict].label}
                  </span>
                </div>

                {/* Concise Two-Column Compare */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[#F5F5F7] p-4">
                    <div className="mb-1 text-xs font-semibold text-[#86868B]">
                      网上传的
                    </div>
                    <p className="text-sm leading-relaxed text-[#424245]">
                      {activeItem.claim.globalStance}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#EFF6FF]/70 p-4">
                    <div className="mb-1 text-xs font-semibold text-[#0066FF]">
                      知乎实测与核查
                    </div>
                    <p className="text-sm leading-relaxed text-[#1D1D1F]">
                      {activeItem.claim.zhihuReality}
                    </p>
                  </div>
                </div>

                {/* Punchy 1-line Key Takeaway */}
                <div
                  className={`mt-3 rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    activeItem.flipped
                      ? "bg-[#0066FF]/10 font-medium text-[#003D99]"
                      : "bg-[#F5F5F7]/70 text-[#424245]"
                  }`}
                >
                  <span className="font-semibold">
                    {activeItem.flipped ? "按你当前条件：" : "一句话结论："}
                  </span>
                  {activeItem.activeOverride?.overrideNote ||
                    activeItem.claim.keyNuance}
                </div>

                {/* Direct Source Chips */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#86868B]">参考出处：</span>
                  {activeItem.claim.evidenceIds.map((evId, evIdx) => {
                    const ev = activeReport.evidences[evId];
                    if (!ev) return null;
                    return (
                      <SourceChipWithHover
                        key={evId}
                        evidence={ev}
                        align={evIdx === 0 ? "left" : "center"}
                        onOpenDrawer={(target) => setSelectedEvidence(target)}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Quiet Collapsible Sources Footer */}
          {(() => {
            const allEv = Object.values(activeReport.evidences);
            const zhihuEv = allEv.filter((e) => e.source === "zhihu");
            const globalEv = allEv.filter((e) => e.source === "global");
            return (
              <section className="rounded-2xl bg-white/75 ring-1 ring-black/[0.05]">
                <button
                  type="button"
                  onClick={() => setSourcesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-5 py-3.5 text-xs text-[#6E6E73] transition hover:text-[#1D1D1F]"
                >
                  <span>
                    知乎实测 {zhihuEv.length} 条
                    {activeReport.funnel.hiddenGemsFound > 0
                      ? `（含 ${activeReport.funnel.hiddenGemsFound} 条低赞好答）`
                      : ""}
                    {globalEv.length > 0 ? ` · 站外参考 ${globalEv.length} 条` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#1D1D1F]">
                    {sourcesExpanded ? "收起来源" : "查看原文来源"}
                    {sourcesExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                {sourcesExpanded && (
                  <div className="space-y-4 border-t border-black/[0.06] p-4">
                    {zhihuEv.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#0066FF]">
                          知乎回答（{zhihuEv.length}）
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {zhihuEv.map((ev, idx) => (
                            <SourceRowWithHover
                              key={ev.id}
                              evidence={ev}
                              align={idx % 2 === 0 ? "left" : "right"}
                              onOpenDrawer={(target) =>
                                setSelectedEvidence(target)
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {globalEv.length > 0 && (
                      <div className="space-y-2 border-t border-black/[0.05] pt-3">
                        <div className="text-xs font-semibold text-[#6E6E73]">
                          站外参考（{globalEv.length}）
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {globalEv.map((ev, idx) => (
                            <SourceRowWithHover
                              key={ev.id}
                              evidence={ev}
                              align={idx % 2 === 0 ? "left" : "right"}
                              onOpenDrawer={(target) =>
                                setSelectedEvidence(target)
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })()}
        </main>
      )}

      {/* Minimal Quiet Footer */}
      <footer className="mx-auto mt-auto w-full max-w-[1120px] px-4 py-5 text-center text-[11px] text-[#86868B]">
        真尺 · GroundTruth · {quotaState?.live ? "知乎开放平台已连接" : "演示模式"}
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
