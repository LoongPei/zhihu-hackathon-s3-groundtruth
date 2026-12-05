"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Heart,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { GroundTruthMark } from "@/components/GroundTruthMark";
import { SourceChipWithHover } from "@/components/SourceHoverCard";
import { VerdictGauge } from "@/components/VerdictGauge";
import {
  buildZhihuCommentDraft,
  evaluateClaimWithConditions,
  VERDICT_META,
  type EvaluatedClaim,
} from "@/lib/verdict";
import { runProgressiveVerify } from "@/lib/verify-client";
import type {
  EvidenceItem,
  FlipAxis,
  PresetEntry,
  VerdictType,
  VerifyReport,
} from "@/lib/types";

interface ZhihuEmbedDemoProps {
  presets: PresetEntry[];
  onSelectEvidence: (ev: EvidenceItem) => void;
}

interface UserQuoteCheck {
  id: string;
  quote: string;
  normalizedQuote: string;
  report: VerifyReport;
  selectedOptions: Record<string, string>;
  flipsLoading?: boolean;
}

interface UnifiedCardItem {
  cardId: string;
  evaluated: EvaluatedClaim;
  evidences: Record<string, EvidenceItem>;
  isUserSelected: boolean;
  userCheckId?: string;
  userQuote?: string;
}

function defaultOptions(axes: FlipAxis[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const axis of axes) {
    res[axis.id] = axis.defaultOptionId || axis.options[0]?.id || "";
  }
  return res;
}

function normalizeQuoteKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s，。！？、；：“”‘’"'.,!?;:()（）【】《》「」\-—]+/g, "")
    .trim();
}

function dominantVerdictForCheck(check: UserQuoteCheck): VerdictType {
  const evals = check.report.claims.map((c) =>
    evaluateClaimWithConditions(c, check.selectedOptions)
  );
  if (evals.length === 0) return "insufficient";
  if (evals.some((e) => e.effectiveVerdict === "debunked")) return "debunked";
  if (evals.some((e) => e.effectiveVerdict === "conditional"))
    return "conditional";
  return evals[0].effectiveVerdict;
}

export function ZhihuEmbedDemo({
  presets,
  onSelectEvidence,
}: ZhihuEmbedDemoProps) {
  const [presetIdx, setPresetIdx] = useState(0);
  const preset = presets[presetIdx];

  const [panelOpen, setPanelOpen] = useState(true);
  // Persisted per-preset user highlighted checks so switching tabs/views keeps underlines & full-article merge
  const [userChecksByPreset, setUserChecksByPreset] = useState<
    Record<string, UserQuoteCheck[]>
  >({});
  // null = whole-answer view (preset + all user checks merged); string = focused on one specific user check
  const [activeUserCheckId, setActiveUserCheckId] = useState<string | null>(
    null
  );

  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [loadingQuote, setLoadingQuote] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [presetOptions, setPresetOptions] = useState<Record<string, string>>(
    () => defaultOptions(preset.report.flipAxes)
  );
  const [focusedCardId, setFocusedCardId] = useState<string | null>(
    preset.report.claims[0]?.id || null
  );

  const [likedAnswer, setLikedAnswer] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Native Zhihu-style selection toolbar
  const answerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  // Simulated comment composer
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postedComments, setPostedComments] = useState<
    Array<{ author: string; text: string; time: string }>
  >([]);

  const abortRef = useRef<AbortController | null>(null);

  const currentUserChecks = useMemo(
    () => userChecksByPreset[preset.id] || [],
    [userChecksByPreset, preset.id]
  );

  const activeUserCheck = useMemo(
    () =>
      activeUserCheckId
        ? currentUserChecks.find((u) => u.id === activeUserCheckId) || null
        : null,
    [activeUserCheckId, currentUserChecks]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 1800);
  };

  const switchPreset = (idx: number) => {
    const next = presets[idx];
    if (!next) return;
    abortRef.current?.abort();
    setPresetIdx(idx);
    setActiveUserCheckId(null);
    setLoadingQuote(null);
    setLiveError(null);
    setIsLiveLoading(false);
    setPresetOptions(defaultOptions(next.report.flipAxes));
    setFocusedCardId(next.report.claims[0]?.id || null);
    setSelectionBubble(null);
    setCommentOpen(false);
    setPostedComments([]);
    setLikedAnswer(false);
    setPanelOpen(true);
  };

  // Fix Issue #1: reliably dismiss selection toolbar when clicking anywhere outside, clearing selection, or pressing ESC
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (
        toolbarRef.current &&
        toolbarRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setSelectionBubble(null);
    };

    const handleSelectionChange = () => {
      const selText = window.getSelection()?.toString().trim() || "";
      if (!selText) {
        setSelectionBubble(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectionBubble(null);
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Build unified card items & evaluated claims for either Single-Quote view or Whole-Answer (Merged!) view
  const presetEvaluated = useMemo(
    () =>
      preset.report.claims.map((c) =>
        evaluateClaimWithConditions(c, presetOptions)
      ),
    [preset.report.claims, presetOptions]
  );

  const displayCards: UnifiedCardItem[] = useMemo(() => {
    if (activeUserCheck) {
      return activeUserCheck.report.claims.map((c) => ({
        cardId: `${activeUserCheck.id}:${c.id}`,
        evaluated: evaluateClaimWithConditions(
          c,
          activeUserCheck.selectedOptions
        ),
        evidences: activeUserCheck.report.evidences,
        isUserSelected: true,
        userCheckId: activeUserCheck.id,
        userQuote: activeUserCheck.quote,
      }));
    }

    // Whole-article view (Fix Issue #4): merge BOTH user-checked quotes AND preset claims!
    const userCards: UnifiedCardItem[] = currentUserChecks.flatMap((check) =>
      check.report.claims.map((c) => ({
        cardId: `${check.id}:${c.id}`,
        evaluated: evaluateClaimWithConditions(c, check.selectedOptions),
        evidences: check.report.evidences,
        isUserSelected: true,
        userCheckId: check.id,
        userQuote: check.quote,
      }))
    );

    const presetCards: UnifiedCardItem[] = presetEvaluated.map((ev) => ({
      cardId: ev.claim.id,
      evaluated: ev,
      evidences: preset.report.evidences,
      isUserSelected: false,
    }));

    return [...userCards, ...presetCards];
  }, [activeUserCheck, currentUserChecks, presetEvaluated, preset.report.evidences]);

  const displayEvaluated = useMemo(
    () => displayCards.map((d) => d.evaluated),
    [displayCards]
  );

  const flippedCount = useMemo(
    () => displayEvaluated.filter((e) => e.flipped).length,
    [displayEvaluated]
  );

  const activeFlipAxes: FlipAxis[] = activeUserCheck
    ? activeUserCheck.report.flipAxes
    : preset.report.flipAxes;

  const activeSelectedOptions: Record<string, string> = activeUserCheck
    ? activeUserCheck.selectedOptions
    : presetOptions;

  const updateActiveOption = (axisId: string, optionId: string) => {
    if (activeUserCheck) {
      setUserChecksByPreset((prev) => ({
        ...prev,
        [preset.id]: (prev[preset.id] || []).map((u) =>
          u.id === activeUserCheck.id
            ? {
                ...u,
                selectedOptions: { ...u.selectedOptions, [axisId]: optionId },
              }
            : u
        ),
      }));
    } else {
      setPresetOptions((prev) => ({ ...prev, [axisId]: optionId }));
    }
  };

  const resetActiveOptions = () => {
    if (activeUserCheck) {
      setUserChecksByPreset((prev) => ({
        ...prev,
        [preset.id]: (prev[preset.id] || []).map((u) =>
          u.id === activeUserCheck.id
            ? { ...u, selectedOptions: defaultOptions(u.report.flipAxes) }
            : u
        ),
      }));
    } else {
      setPresetOptions(defaultOptions(preset.report.flipAxes));
    }
  };

  const isDefaultCond = useMemo(
    () =>
      activeFlipAxes.every(
        (a) =>
          activeSelectedOptions[a.id] ===
          (a.defaultOptionId || a.options[0]?.id)
      ),
    [activeFlipAxes, activeSelectedOptions]
  );

  const handleMouseUp = () => {
    // Let browser finalize selection before reading
    requestAnimationFrame(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() || "";
      if (text.length < 4 || text.length > 260 || !answerRef.current) {
        setSelectionBubble(null);
        return;
      }
      const anchorNode = sel?.anchorNode;
      if (!anchorNode || !answerRef.current.contains(anchorNode)) {
        setSelectionBubble(null);
        return;
      }
      const range = sel?.getRangeAt(0);
      if (!range) return;
      const rect = range.getBoundingClientRect();
      const containerRect = answerRef.current.getBoundingClientRect();
      setSelectionBubble({
        text,
        x: Math.max(
          132,
          Math.min(
            containerRect.width - 132,
            rect.left - containerRect.left + rect.width / 2
          )
        ),
        y: rect.top - containerRect.top - 64,
      });
    });
  };

  const clearBrowserSelection = () => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    setSelectionBubble(null);
  };

  const verifyHighlightedText = async (quote: string) => {
    clearBrowserSelection();
    setPanelOpen(true);
    setLiveError(null);

    const norm = normalizeQuoteKey(quote);

    // 1. If matches a preset span, jump right to it cleanly
    const matchedPresetClaim = preset.report.claims.find((c) => {
      if (!c.sourceSpan) return false;
      const ns = normalizeQuoteKey(c.sourceSpan);
      return ns === norm || norm.includes(ns) || ns.includes(norm);
    });
    if (matchedPresetClaim) {
      setActiveUserCheckId(null);
      setFocusedCardId(matchedPresetClaim.id);
      return;
    }

    // 2. If user already verified this exact quote earlier, instant replay without re-calling API!
    const existingCheck = currentUserChecks.find(
      (u) => u.normalizedQuote === norm
    );
    if (existingCheck) {
      setActiveUserCheckId(existingCheck.id);
      setFocusedCardId(
        `${existingCheck.id}:${existingCheck.report.claims[0]?.id || "c1"}`
      );
      return;
    }

    // 3. Call real backend with scope="quote" & contextTitle (evidence-driven, deterministic!)
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingQuote(quote);
    setIsLiveLoading(true);
    const newId = `uq_${Date.now().toString(36)}`;
    try {
      await runProgressiveVerify({
        input: quote,
        scope: "quote",
        contextTitle: preset.zhihuAnswer.questionTitle,
        signal: controller.signal,
        onBaseReport: (report, pendingFlips) => {
          const newCheck: UserQuoteCheck = {
            id: newId,
            quote,
            normalizedQuote: norm,
            report,
            selectedOptions: defaultOptions(report.flipAxes),
            flipsLoading: pendingFlips,
          };
          setUserChecksByPreset((prev) => {
            const list = (prev[preset.id] || []).filter(
              (item) => item.normalizedQuote !== norm
            );
            return { ...prev, [preset.id]: [newCheck, ...list] };
          });
          setActiveUserCheckId(newId);
          setFocusedCardId(`${newId}:${report.claims[0]?.id || "c1"}`);
          setIsLiveLoading(false);
          setLoadingQuote(null);
        },
        onFlipsReady: (completeReport) => {
          setUserChecksByPreset((prev) => ({
            ...prev,
            [preset.id]: (prev[preset.id] || []).map((item) =>
              item.id === newId
                ? {
                    ...item,
                    report: completeReport,
                    selectedOptions: defaultOptions(completeReport.flipAxes),
                    flipsLoading: false,
                  }
                : item
            ),
          }));
        },
        onFlipsError: () => {
          setUserChecksByPreset((prev) => ({
            ...prev,
            [preset.id]: (prev[preset.id] || []).map((item) =>
              item.id === newId ? { ...item, flipsLoading: false } : item
            ),
          }));
        },
      });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setLiveError((err as Error)?.message || "实时核验暂不可用");
      }
    } finally {
      setIsLiveLoading(false);
      setLoadingQuote(null);
    }
  };

  // Fix Issue #3: render underlines for BOTH preset spans AND all user-verified quotes!
  const renderParagraphWithSpans = (para: string) => {
    type SpanMatch = {
      start: number;
      end: number;
      verdict: VerdictType;
      isUser: boolean;
      isFocused: boolean;
      onClick: () => void;
      title: string;
    };

    const matches: SpanMatch[] = [];

    // Add user-verified quote highlights first (higher priority so user's own selection always shows!)
    currentUserChecks.forEach((check) => {
      const pos = para.indexOf(check.quote);
      if (pos === -1) return;
      const end = pos + check.quote.length;
      const overlaps = matches.some((m) => !(end <= m.start || pos >= m.end));
      if (overlaps) return;

      const verdict = dominantVerdictForCheck(check);
      const isFocused =
        panelOpen &&
        (activeUserCheckId === check.id ||
          (activeUserCheckId === null &&
            Boolean(focusedCardId?.startsWith(`${check.id}:`))));

      matches.push({
        start: pos,
        end,
        verdict,
        isUser: true,
        isFocused,
        onClick: () => {
          setPanelOpen(true);
          setActiveUserCheckId(check.id);
          setFocusedCardId(`${check.id}:${check.report.claims[0]?.id || "c1"}`);
        },
        title: `你划选核验的句子（${VERDICT_META[verdict].label}）· 点击回看`,
      });
    });

    // Add preset span highlights
    preset.report.claims.forEach((c) => {
      if (!c.sourceSpan) return;
      const pos = para.indexOf(c.sourceSpan);
      if (pos === -1) return;
      const end = pos + c.sourceSpan.length;
      const overlaps = matches.some((m) => !(end <= m.start || pos >= m.end));
      if (overlaps) return;

      const ev = presetEvaluated.find((x) => x.claim.id === c.id);
      const verdict = ev ? ev.effectiveVerdict : c.verdict;
      const isFocused =
        panelOpen && activeUserCheckId === null && focusedCardId === c.id;

      matches.push({
        start: pos,
        end,
        verdict,
        isUser: false,
        isFocused,
        onClick: () => {
          setPanelOpen(true);
          setActiveUserCheckId(null);
          setFocusedCardId(c.id);
        },
        title: `点击在右侧查看核验（${VERDICT_META[verdict].label}）`,
      });
    });

    if (matches.length === 0) return para;
    matches.sort((a, b) => a.start - b.start);

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    matches.forEach((m, i) => {
      if (m.start > cursor) {
        nodes.push(<span key={`t-${i}`}>{para.slice(cursor, m.start)}</span>);
      }
      const meta = VERDICT_META[m.verdict];
      nodes.push(
        <button
          key={`m-${i}`}
          type="button"
          onClick={m.onClick}
          title={m.title}
          className={`inline cursor-pointer rounded-md px-1 py-0.5 text-left underline decoration-2 underline-offset-4 transition ${
            m.isUser ? "decoration-solid" : "decoration-dotted"
          } ${
            panelOpen
              ? `${meta.highlightClass} ${meta.underlineClass}`
              : "decoration-[#0066FF]/55 hover:bg-[#EFF6FF]"
          } ${m.isFocused ? "font-medium ring-1 ring-black/15" : ""}`}
        >
          <span>{para.slice(m.start, m.end)}</span>
          {m.isUser && (
            <sup className="ml-0.5 inline-block rounded-full bg-[#0066FF] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white">
              已验
            </sup>
          )}
        </button>
      );
      cursor = m.end;
    });
    if (cursor < para.length) {
      nodes.push(<span key="tail">{para.slice(cursor)}</span>);
    }
    return nodes;
  };

  const openCommentDraft = (quotePrefix?: string) => {
    if (quotePrefix) {
      setCommentText(`关于「${quotePrefix}」：\n`);
      setCommentOpen(true);
      return;
    }
    const baseReport = activeUserCheck ? activeUserCheck.report : preset.report;
    const baseOpts = activeUserCheck
      ? activeUserCheck.selectedOptions
      : presetOptions;
    setCommentText(buildZhihuCommentDraft(baseReport, baseOpts));
    setCommentOpen(true);
  };

  const submitSimulatedComment = () => {
    if (!commentText.trim()) return;
    setPostedComments((prev) => [
      { author: "我（知友）", text: commentText.trim(), time: "刚刚" },
      ...prev,
    ]);
    setCommentOpen(false);
    setCommentText("");
  };

  return (
    <div className="space-y-5">
      {/* Top Scenario Switcher Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/85 px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.05]">
        <div className="flex items-center gap-2.5 text-xs text-[#6E6E73]">
          <span className="rounded-full bg-[#0066FF]/10 px-2.5 py-1 font-semibold text-[#0066FF]">
            知乎刷回答实景
          </span>
          <span>
            读回答有怀疑时，<strong>划选任意句子</strong>弹原生工具条点「真尺验真」，验完会自动留划线方便回看。
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {presets.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => switchPreset(idx)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                idx === presetIdx
                  ? "bg-[#1D1D1F] text-white"
                  : "bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]"
              }`}
            >
              {p.tag}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Zhihu Reading Area + Docked Companion Sidebar */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left: Native Zhihu Answer Card */}
        <article
          className={`apple-surface relative rounded-[24px] p-6 transition-all sm:p-7 ${
            panelOpen ? "lg:col-span-7" : "lg:col-span-12"
          }`}
        >
          {/* Floating lightweight toast inside answer */}
          {toastMsg && (
            <div className="pointer-events-none absolute top-4 right-5 z-30 rounded-full bg-[#1D1D1F] px-3 py-1 text-xs font-medium text-white shadow-md">
              {toastMsg}
            </div>
          )}

          {/* Question Header */}
          <div className="border-b border-black/[0.06] pb-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs text-[#86868B]">
              <span className="font-bold text-[#0066FF]">知乎</span>
              <span>·</span>
              <span>{preset.zhihuAnswer.questionStats}</span>
            </div>
            <h1 className="text-xl font-bold leading-snug tracking-tight text-[#1D1D1F]">
              {preset.zhihuAnswer.questionTitle}
            </h1>
          </div>

          {/* Author Row */}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0066FF]/10 text-sm font-bold text-[#0066FF]">
                {preset.zhihuAnswer.authorName.slice(0, 1)}
              </div>
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">
                  {preset.zhihuAnswer.authorName}
                </div>
                <div className="text-xs text-[#86868B]">
                  {preset.zhihuAnswer.authorBio} ·{" "}
                  {preset.zhihuAnswer.publishDate}
                </div>
              </div>
            </div>
            <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-xs text-[#6E6E73]">
              划选任意句子呼出知乎工具条
            </span>
          </div>

          {/* Answer Body with Native Zhihu 4-Action Selection Toolbar (Fix Issue #1 & #2) */}
          <div
            ref={answerRef}
            onMouseUp={handleMouseUp}
            className="relative mt-5 space-y-4 text-[15px] leading-[1.88] text-[#1D1D1F]"
          >
            {selectionBubble && (
              <div
                ref={toolbarRef}
                style={{
                  left: `${selectionBubble.x}px`,
                  top: `${selectionBubble.y}px`,
                }}
                onMouseDown={(e) => e.preventDefault()}
                className="absolute z-30 -translate-x-1/2 select-none"
              >
                <div className="flex items-center gap-1 rounded-xl bg-[#2E3035] px-2 py-1.5 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)]">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          selectionBubble.text
                        );
                        showToast("已复制选中内容");
                      } catch {
                        showToast("复制失败");
                      }
                      clearBrowserSelection();
                    }}
                    className="flex min-w-[46px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-white/85 transition hover:bg-white/10 hover:text-white"
                  >
                    <Copy className="h-4 w-4" />
                    <span className="text-[10.5px] leading-none">复制</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLikedAnswer(true);
                      showToast("已喜欢该回答");
                      clearBrowserSelection();
                    }}
                    className="flex min-w-[46px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-white/85 transition hover:bg-white/10 hover:text-white"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        likedAnswer ? "fill-rose-400 text-rose-400" : ""
                      }`}
                    />
                    <span className="text-[10.5px] leading-none">喜欢</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const q = selectionBubble.text;
                      clearBrowserSelection();
                      openCommentDraft(q);
                    }}
                    className="flex min-w-[46px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-white/85 transition hover:bg-white/10 hover:text-white"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span className="text-[10.5px] leading-none">评论</span>
                  </button>

                  <div className="mx-0.5 h-7 w-px bg-white/15" />

                  <button
                    type="button"
                    onClick={() => verifyHighlightedText(selectionBubble.text)}
                    className="flex min-w-[56px] flex-col items-center gap-1 rounded-lg bg-[#0066FF]/25 px-2.5 py-1 text-white transition hover:bg-[#0066FF]"
                  >
                    <GroundTruthMark size={16} className="text-white" />
                    <span className="text-[10.5px] font-medium leading-none">
                      真尺验真
                    </span>
                  </button>
                </div>
                {/* Pointer Triangle */}
                <div className="mx-auto h-0 w-0 border-x-[6px] border-t-[6px] border-x-transparent border-t-[#2E3035]" />
              </div>
            )}

            {preset.zhihuAnswer.paragraphs.map((para, idx) => (
              <p key={idx}>{renderParagraphWithSpans(para)}</p>
            ))}
          </div>

          {/* Native Zhihu Bottom Action Bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center overflow-hidden rounded-lg bg-[#EFF6FF] text-xs font-semibold text-[#0066FF]">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5">
                  <ThumbsUp className="h-3.5 w-3.5" /> 赞同{" "}
                  {preset.zhihuAnswer.voteCount}
                </span>
                <span className="h-4 w-px bg-[#0066FF]/20" />
                <span className="px-2 py-1.5">
                  <ThumbsDown className="h-3.5 w-3.5" />
                </span>
              </div>

              <button
                type="button"
                onClick={() => openCommentDraft()}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#6E6E73] transition hover:bg-[#F5F5F7] hover:text-[#1D1D1F]"
              >
                <MessageCircle className="h-3.5 w-3.5" />{" "}
                {preset.zhihuAnswer.commentCount + postedComments.length} 条评论
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#6E6E73]">
                <Bookmark className="h-3.5 w-3.5" /> 收藏
              </span>

              <button
                type="button"
                onClick={() => setLikedAnswer((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition hover:bg-[#F5F5F7] ${
                  likedAnswer ? "text-rose-600" : "text-[#6E6E73]"
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${likedAnswer ? "fill-rose-500" : ""}`}
                />
                <span>喜欢</span>
              </button>
            </div>

            {/* Embedded GroundTruth Action Pill */}
            <button
              type="button"
              onClick={() => {
                setActiveUserCheckId(null);
                setPanelOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                panelOpen
                  ? "bg-[#1D1D1F] text-white"
                  : "bg-[#0066FF] text-white shadow-xs hover:bg-[#0052CC]"
              }`}
            >
              <GroundTruthMark size={15} className="text-current" />
              <span>{panelOpen ? "收起真尺" : "真尺验真"}</span>
            </button>
          </div>

          {/* Simulated In-Answer Comment Section */}
          {(commentOpen || postedComments.length > 0) && (
            <div className="mt-5 rounded-2xl bg-[#F5F5F7] p-4">
              <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-[#1D1D1F]">
                <span>评论区（核验结果反哺讨论）</span>
                {commentOpen && (
                  <button
                    type="button"
                    onClick={() => setCommentOpen(false)}
                    className="text-[#86868B] hover:text-[#1D1D1F]"
                  >
                    取消
                  </button>
                )}
              </div>

              {commentOpen && (
                <div className="space-y-2.5">
                  <textarea
                    rows={5}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    className="w-full resize-none rounded-xl border border-black/[0.08] bg-white p-3 text-xs leading-relaxed text-[#1D1D1F] outline-none focus:border-[#0066FF]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={submitSimulatedComment}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0066FF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0052CC]"
                    >
                      <Send className="h-3 w-3" /> 发布补充评论
                    </button>
                  </div>
                </div>
              )}

              {postedComments.length > 0 && (
                <div className="mt-3 space-y-2">
                  {postedComments.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white p-3 text-xs leading-relaxed text-[#1D1D1F]"
                    >
                      <div className="mb-1 flex items-center justify-between text-[11px] text-[#86868B]">
                        <span className="font-semibold text-[#1D1D1F]">
                          {c.author}
                        </span>
                        <span>{c.time} · 由真尺附带实测出处</span>
                      </div>
                      <p className="whitespace-pre-wrap">{c.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </article>

        {/* Right: Docked Companion Sidebar ("尊嘟假嘟 · 真尺伴读") */}
        {panelOpen && (
          <aside className="apple-surface rounded-[24px] p-5 lg:sticky lg:top-20 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3.5">
              <div className="flex items-center gap-2">
                <GroundTruthMark size={20} className="text-[#1D1D1F]" />
                <span className="text-sm font-bold text-[#1D1D1F]">
                  尊嘟假嘟 · 真尺伴读
                </span>
                {activeUserCheck && (
                  <span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                    划词实时
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {activeUserCheck && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetFirstCard = `${activeUserCheck.id}:${
                        activeUserCheck.report.claims[0]?.id || "c1"
                      }`;
                      setActiveUserCheckId(null);
                      setFocusedCardId(targetFirstCard);
                    }}
                    className="rounded-full bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#0066FF] transition hover:bg-[#0066FF] hover:text-white"
                  >
                    看整篇
                    {currentUserChecks.length > 0
                      ? `（含 ${currentUserChecks.length} 句划选）`
                      : ""}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="rounded-full p-1 text-[#86868B] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]"
                  aria-label="收起侧栏"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isLiveLoading ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <div className="relative flex h-12 w-12 items-center justify-center">
                  <span className="animate-gentle-pulse absolute inset-0 rounded-full bg-[#0066FF]/20" />
                  <Loader2 className="h-6 w-6 animate-spin text-[#0066FF]" />
                </div>
                <p className="mt-4 text-sm font-semibold text-[#1D1D1F]">
                  正在查知乎一线实测…
                </p>
                {loadingQuote && (
                  <p className="mt-1.5 line-clamp-2 max-w-xs text-xs text-[#86868B]">
                    「{loadingQuote}」
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {liveError && (
                  <div className="rounded-xl bg-[#FFF1F2] px-3 py-2 text-xs text-[#BE123C]">
                    {liveError}
                  </div>
                )}

                {activeUserCheck && (
                  <div className="space-y-1.5 rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 text-xs">
                    {activeUserCheck.report.verdictHeadline && (
                      <div className="font-bold text-[#1D1D1F]">
                        {activeUserCheck.report.verdictHeadline}
                      </div>
                    )}
                    <div className="text-[#6E6E73]">
                      划选句：「{activeUserCheck.quote}」
                    </div>
                  </div>
                )}

                {/* Visual Gauge (In whole-article mode, automatically includes user-checked claims too!) */}
                <VerdictGauge
                  evaluatedClaims={displayEvaluated}
                  flippedCount={flippedCount}
                  baseOverallVerdict={
                    activeUserCheck
                      ? activeUserCheck.report.overallVerdict
                      : undefined
                  }
                  compact
                />

                {/* Evidence-Driven Condition Switcher — ONLY shown when real evidence supports trade-offs */}
                {activeUserCheck?.flipsLoading && activeFlipAxes.length === 0 && (
                  <div className="flex items-center gap-2 rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5 text-[11px] text-[#6E6E73]">
                    <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#0066FF]" />
                    <span>正在提炼前提反转条件…</span>
                  </div>
                )}

                {activeFlipAxes.length > 0 && (
                  <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#6E6E73]">
                      <span>按你的情况切一下</span>
                      {!isDefaultCond && (
                        <button
                          type="button"
                          onClick={resetActiveOptions}
                          className="inline-flex items-center gap-0.5 text-[#0066FF]"
                        >
                          <RotateCcw className="h-3 w-3" /> 重置
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {activeFlipAxes.slice(0, 3).map((axis) => (
                        <div
                          key={axis.id}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span className="text-[11px] text-[#86868B]">
                            {axis.label}：
                          </span>
                          {axis.options.map((opt) => {
                            const active =
                              activeSelectedOptions[axis.id] === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                title={opt.description}
                                onClick={() =>
                                  updateActiveOption(axis.id, opt.id)
                                }
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                                  active
                                    ? "bg-[#1D1D1F] text-white"
                                    : "bg-white text-[#6E6E73] hover:text-[#1D1D1F]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Collapsible Claim Cards with Clear Expand/Collapse Affordance (Fix Issue #5) */}
                <div className="space-y-2.5">
                  {displayCards.map((card) => {
                    const { evaluated, evidences, isUserSelected, userCheckId } =
                      card;
                    const meta = VERDICT_META[evaluated.effectiveVerdict];
                    const isOpen = focusedCardId === card.cardId;
                    const refs = evaluated.claim.evidenceIds
                      .map((id) => evidences[id])
                      .filter(Boolean);

                    return (
                      <div
                        key={card.cardId}
                        className={`rounded-2xl border p-3.5 transition ${
                          isOpen
                            ? "border-black/[0.14] bg-white shadow-xs"
                            : "border-black/[0.04] bg-[#F5F5F7]/75 hover:border-black/[0.12] hover:bg-[#F5F5F7]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFocusedCardId(isOpen ? null : card.cardId)
                          }
                          aria-expanded={isOpen}
                          className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${meta.pillClass}`}
                              >
                                {meta.label}
                              </span>
                              {isUserSelected && !activeUserCheck && (
                                <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10.5px] font-semibold text-[#0066FF]">
                                  你划选的
                                </span>
                              )}
                              {evaluated.flipped && (
                                <span className="text-[10.5px] font-semibold text-[#0066FF]">
                                  已反转
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold leading-snug text-[#1D1D1F]">
                              {evaluated.claim.claimText}
                            </div>
                          </div>

                          {/* Explicit Click-to-Expand Visual Cue */}
                          <span className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[11px] text-[#86868B]">
                            {!isOpen && <span>展开</span>}
                            <ChevronDown
                              className={`h-4 w-4 transition-transform duration-200 ${
                                isOpen ? "rotate-180 text-[#1D1D1F]" : ""
                              }`}
                            />
                          </span>
                        </button>

                        {isOpen && (
                          <div className="mt-2.5 space-y-2.5 border-t border-black/[0.06] pt-2.5">
                            <p className="text-xs leading-relaxed text-[#424245]">
                              {evaluated.activeOverride?.overrideNote ||
                                evaluated.claim.keyNuance}
                            </p>
                            {isUserSelected &&
                              !activeUserCheck &&
                              userCheckId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveUserCheckId(userCheckId)
                                  }
                                  className="text-[11px] font-semibold text-[#0066FF] hover:underline"
                                >
                                  单独查看此句完整实测与条件 →
                                </button>
                              )}
                            {refs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {refs.slice(0, 3).map((ev) => (
                                  <SourceChipWithHover
                                    key={ev.id}
                                    evidence={ev}
                                    align="right"
                                    onOpenDrawer={(target) =>
                                      onSelectEvidence(target)
                                    }
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Community Loop CTA */}
                <button
                  type="button"
                  onClick={() => openCommentDraft()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7] py-2.5 text-xs font-semibold text-[#1D1D1F] transition hover:bg-[#1D1D1F] hover:text-white"
                >
                  {postedComments.length > 0 ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> 再补一条带出处评论
                    </>
                  ) : (
                    <>
                      <MessageSquarePlus className="h-3.5 w-3.5" />{" "}
                      生成带出处的评论补充
                    </>
                  )}
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
