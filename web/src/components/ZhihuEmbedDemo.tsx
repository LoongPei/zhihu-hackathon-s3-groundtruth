"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsUp,
  X,
} from "lucide-react";
import { GroundTruthMark } from "@/components/GroundTruthMark";
import { VerdictGauge } from "@/components/VerdictGauge";
import {
  buildZhihuCommentDraft,
  evaluateClaimWithConditions,
  VERDICT_META,
} from "@/lib/verdict";
import type {
  EvidenceItem,
  FlipAxis,
  PresetEntry,
  VerifyReport,
  VerifyStreamEvent,
} from "@/lib/types";

interface ZhihuEmbedDemoProps {
  presets: PresetEntry[];
  onSelectEvidence: (ev: EvidenceItem) => void;
}

function defaultOptions(axes: FlipAxis[]): Record<string, string> {
  const res: Record<string, string> = {};
  for (const axis of axes) {
    res[axis.id] = axis.defaultOptionId || axis.options[0]?.id || "";
  }
  return res;
}

export function ZhihuEmbedDemo({
  presets,
  onSelectEvidence,
}: ZhihuEmbedDemoProps) {
  const [presetIdx, setPresetIdx] = useState(0);
  const preset = presets[presetIdx];

  const [panelOpen, setPanelOpen] = useState(true);
  const [liveReport, setLiveReport] = useState<VerifyReport | null>(null);
  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [liveQuote, setLiveQuote] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(
    () => defaultOptions(preset.report.flipAxes)
  );
  const [focusedClaimId, setFocusedClaimId] = useState<string | null>(
    preset.report.claims[0]?.id || null
  );

  // Selection popover state for highlight-to-verify inside the Zhihu answer
  const answerRef = useRef<HTMLDivElement | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  // Interactive simulated comment composer (shows ecosystem feedback loop)
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postedComments, setPostedComments] = useState<
    Array<{ author: string; text: string; time: string }>
  >([]);

  const abortRef = useRef<AbortController | null>(null);

  const activeReport = liveReport || preset.report;

  useEffect(() => {
    abortRef.current?.abort();
    setLiveReport(null);
    setLiveQuote(null);
    setLiveError(null);
    setIsLiveLoading(false);
    setSelectedOptions(defaultOptions(preset.report.flipAxes));
    setFocusedClaimId(preset.report.claims[0]?.id || null);
    setSelectionBubble(null);
    setCommentOpen(false);
    setPostedComments([]);
    setPanelOpen(true);
  }, [preset]);

  const evaluatedClaims = useMemo(
    () =>
      activeReport.claims.map((c) =>
        evaluateClaimWithConditions(c, selectedOptions)
      ),
    [activeReport.claims, selectedOptions]
  );

  const flippedCount = useMemo(
    () => evaluatedClaims.filter((c) => c.flipped).length,
    [evaluatedClaims]
  );

  const isDefaultCond = useMemo(
    () =>
      activeReport.flipAxes.every(
        (a) => selectedOptions[a.id] === (a.defaultOptionId || a.options[0]?.id)
      ),
    [activeReport.flipAxes, selectedOptions]
  );

  const handleMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim() || "";
    if (text.length < 6 || text.length > 260 || !answerRef.current) {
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
        90,
        Math.min(
          containerRect.width - 90,
          rect.left - containerRect.left + rect.width / 2
        )
      ),
      y: Math.max(8, rect.top - containerRect.top - 46),
    });
  };

  const verifyHighlightedText = async (quote: string) => {
    setSelectionBubble(null);
    setPanelOpen(true);
    setLiveError(null);

    // If selection directly matches one of the answer's preset spans, snap immediately
    const matchedClaim = preset.report.claims.find(
      (c) =>
        c.sourceSpan &&
        (quote.includes(c.sourceSpan) || c.sourceSpan.includes(quote))
    );
    if (matchedClaim && !liveReport) {
      setFocusedClaimId(matchedClaim.id);
      return;
    }

    // Otherwise trigger REAL live Zhihu API verification right inside the Zhihu sidebar!
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLiveQuote(quote);
    setIsLiveLoading(true);
    try {
      const resp = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: `问题：${preset.zhihuAnswer.questionTitle}\n回答中的这句话：「${quote}」`,
        }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err?.error || "核验请求失败");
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
          const ev = JSON.parse(line.slice(6)) as VerifyStreamEvent;
          if (ev.type === "report") {
            setLiveReport(ev.report);
            setSelectedOptions(defaultOptions(ev.report.flipAxes));
            setFocusedClaimId(ev.report.claims[0]?.id || null);
          } else if (ev.type === "error") {
            setLiveError(ev.message);
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setLiveError((err as Error)?.message || "实时核验暂不可用");
      }
    } finally {
      setIsLiveLoading(false);
    }
  };

  const renderParagraphWithSpans = (para: string) => {
    const matches: Array<{
      start: number;
      end: number;
      claimIdx: number;
      claimId: string;
    }> = [];

    preset.report.claims.forEach((c, idx) => {
      if (!c.sourceSpan) return;
      const pos = para.indexOf(c.sourceSpan);
      if (pos !== -1) {
        matches.push({
          start: pos,
          end: pos + c.sourceSpan.length,
          claimIdx: idx,
          claimId: c.id,
        });
      }
    });

    if (matches.length === 0) return para;
    matches.sort((a, b) => a.start - b.start);

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    matches.forEach((m, i) => {
      if (m.start > cursor) {
        nodes.push(<span key={`t-${i}`}>{para.slice(cursor, m.start)}</span>);
      }
      const ev = !liveReport
        ? evaluatedClaims.find((x) => x.claim.id === m.claimId)
        : null;
      const meta = ev ? VERDICT_META[ev.effectiveVerdict] : null;
      const isFocused = !liveReport && focusedClaimId === m.claimId && panelOpen;
      nodes.push(
        <button
          key={`m-${i}`}
          type="button"
          onClick={() => {
            setLiveReport(null);
            setLiveQuote(null);
            setPanelOpen(true);
            setFocusedClaimId(m.claimId);
          }}
          title="点击在右侧用真尺核验这句话"
          className={`inline cursor-pointer rounded-md px-1 py-0.5 text-left underline decoration-dotted decoration-2 underline-offset-4 transition ${
            panelOpen && meta
              ? `${meta.highlightClass} ${meta.underlineClass}`
              : "decoration-[#0066FF]/55 hover:bg-[#EFF6FF]"
          } ${isFocused ? "font-medium" : ""}`}
        >
          {para.slice(m.start, m.end)}
        </button>
      );
      cursor = m.end;
    });
    if (cursor < para.length) {
      nodes.push(<span key="tail">{para.slice(cursor)}</span>);
    }
    return nodes;
  };

  const openCommentDraft = () => {
    setCommentText(buildZhihuCommentDraft(activeReport, selectedOptions));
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
      {/* Gentle Context Banner + Scenario Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/80 px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.05]">
        <div className="flex items-center gap-2.5 text-xs text-[#6E6E73]">
          <span className="rounded-full bg-[#0066FF]/10 px-2.5 py-1 font-semibold text-[#0066FF]">
            知乎主站衔接演示
          </span>
          <span>
            刷回答产生怀疑时，<strong>直接划选任意句子</strong>或点回答底部的{" "}
            <strong className="text-[#1D1D1F]">真尺验真</strong>，无需跳出当前页。
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {presets.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetIdx(idx)}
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

      {/* Authentic Zhihu Reading Layout + Docked Companion Panel */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left: Simulated Zhihu Q&A Answer Card */}
        <article
          className={`apple-surface rounded-[24px] p-6 transition-all sm:p-7 ${
            panelOpen ? "lg:col-span-7" : "lg:col-span-12"
          }`}
        >
          {/* Zhihu Question Header */}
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
          <div className="mt-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0066FF]/10 text-sm font-bold text-[#0066FF]">
                {preset.zhihuAnswer.authorName.slice(0, 1)}
              </div>
              <div>
                <div className="text-sm font-semibold text-[#1D1D1F]">
                  {preset.zhihuAnswer.authorName}
                </div>
                <div className="text-xs text-[#86868B]">
                  {preset.zhihuAnswer.authorBio} · {preset.zhihuAnswer.publishDate}
                </div>
              </div>
            </div>
            <span className="rounded-full bg-[#F5F5F7] px-3 py-1 text-xs text-[#6E6E73]">
              可鼠标划词任意句子验真
            </span>
          </div>

          {/* Answer Body with Real Selection Popover */}
          <div
            ref={answerRef}
            onMouseUp={handleMouseUp}
            className="relative mt-5 space-y-4 text-[15px] leading-[1.85] text-[#1D1D1F]"
          >
            {selectionBubble && (
              <div
                style={{
                  left: `${selectionBubble.x}px`,
                  top: `${selectionBubble.y}px`,
                }}
                className="absolute z-20 -translate-x-1/2"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => verifyHighlightedText(selectionBubble.text)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#0066FF]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>真尺验一下这句话</span>
                </button>
              </div>
            )}

            {preset.zhihuAnswer.paragraphs.map((para, idx) => (
              <p key={idx}>{renderParagraphWithSpans(para)}</p>
            ))}
          </div>

          {/* Native Zhihu Action Bar with Seamless GroundTruth Trigger */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0066FF]/10 px-3.5 py-1.5 text-xs font-semibold text-[#0066FF]">
                <ThumbsUp className="h-3.5 w-3.5" /> 赞同 {preset.zhihuAnswer.voteCount}
              </span>
              <button
                type="button"
                onClick={openCommentDraft}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#6E6E73] transition hover:bg-[#F5F5F7] hover:text-[#1D1D1F]"
              >
                <MessageCircle className="h-3.5 w-3.5" />{" "}
                {preset.zhihuAnswer.commentCount + postedComments.length} 条评论
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#6E6E73]">
                <Bookmark className="h-3.5 w-3.5" /> 收藏
              </span>
            </div>

            {/* Native Embedded Trigger Pill */}
            <button
              type="button"
              onClick={() => {
                setLiveReport(null);
                setLiveQuote(null);
                setPanelOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                panelOpen
                  ? "bg-[#1D1D1F] text-white"
                  : "bg-[#0066FF] text-white shadow-sm hover:bg-[#0052CC]"
              }`}
            >
              <GroundTruthMark size={15} className="text-current" />
              <span>{panelOpen ? "收起真尺侧栏" : "真尺验真"}</span>
            </button>
          </div>

          {/* Simulated In-Answer Comment Section (Ecosystem Feedback Loop) */}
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
                    rows={4}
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

        {/* Right: Docked Native Companion Card (Apple-clean narrow sidebar) */}
        {panelOpen && (
          <aside className="apple-surface rounded-[24px] p-5 lg:sticky lg:top-20 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3.5">
              <div className="flex items-center gap-2">
                <GroundTruthMark size={20} className="text-[#1D1D1F]" />
                <span className="text-sm font-bold text-[#1D1D1F]">
                  真尺伴读核验
                </span>
                {liveReport && (
                  <span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                    划词实时
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {liveReport && (
                  <button
                    type="button"
                    onClick={() => {
                      setLiveReport(null);
                      setLiveQuote(null);
                      setSelectedOptions(defaultOptions(preset.report.flipAxes));
                      setFocusedClaimId(preset.report.claims[0]?.id || null);
                    }}
                    className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#0066FF] hover:bg-[#EFF6FF]"
                  >
                    看整篇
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
                  正在用知乎一线实测核对这句话…
                </p>
                {liveQuote && (
                  <p className="mt-1.5 line-clamp-2 max-w-xs text-xs text-[#86868B]">
                    「{liveQuote}」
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

                {liveQuote && liveReport && (
                  <div className="rounded-xl bg-[#F5F5F7] px-3 py-2 text-xs text-[#6E6E73]">
                    核对划选句：<span className="text-[#1D1D1F]">「{liveQuote}」</span>
                  </div>
                )}

                {/* Visual Gauge */}
                <VerdictGauge
                  evaluatedClaims={evaluatedClaims}
                  flippedCount={flippedCount}
                  compact
                />

                {/* Tappable Personal Condition Pills */}
                {activeReport.flipAxes.length > 0 && (
                  <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#6E6E73]">
                      <span>按你的情况切一下</span>
                      {!isDefaultCond && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedOptions(
                              defaultOptions(activeReport.flipAxes)
                            )
                          }
                          className="inline-flex items-center gap-0.5 text-[#0066FF]"
                        >
                          <RotateCcw className="h-3 w-3" /> 重置
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {activeReport.flipAxes.slice(0, 2).map((axis) => (
                        <div
                          key={axis.id}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span className="text-[11px] text-[#86868B]">
                            {axis.label}：
                          </span>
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

                {/* Concise Claim List with 1-Click Zhihu Counter-Evidence */}
                <div className="space-y-2.5">
                  {evaluatedClaims.map((item) => {
                    const meta = VERDICT_META[item.effectiveVerdict];
                    const isOpen = focusedClaimId === item.claim.id;
                    const refs = item.claim.evidenceIds
                      .map((id) => activeReport.evidences[id])
                      .filter(Boolean);

                    return (
                      <div
                        key={item.claim.id}
                        className={`rounded-2xl border p-3.5 transition ${
                          isOpen
                            ? "border-black/[0.14] bg-white shadow-xs"
                            : "border-transparent bg-[#F5F5F7]/75 hover:bg-[#F5F5F7]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFocusedClaimId(isOpen ? null : item.claim.id)
                          }
                          className="flex w-full items-start justify-between gap-2 text-left"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${meta.pillClass}`}
                              >
                                {meta.label}
                              </span>
                              {item.flipped && (
                                <span className="text-[10.5px] font-semibold text-[#0066FF]">
                                  已反转
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold leading-snug text-[#1D1D1F]">
                              {item.claim.claimText}
                            </div>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="mt-2.5 space-y-2.5 border-t border-black/[0.06] pt-2.5">
                            <p className="text-xs leading-relaxed text-[#424245]">
                              {item.activeOverride?.overrideNote ||
                                item.claim.keyNuance}
                            </p>
                            {refs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {refs.slice(0, 2).map((ev) => (
                                  <button
                                    key={ev.id}
                                    type="button"
                                    onClick={() => onSelectEvidence(ev)}
                                    className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-medium text-[#0066FF] transition hover:bg-[#0066FF] hover:text-white"
                                  >
                                    <span>@{ev.authorName}</span>
                                    {ev.isHiddenGem && <span>· 低赞好答</span>}
                                    <ArrowUpRight className="h-3 w-3" />
                                  </button>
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
                  onClick={openCommentDraft}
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
