"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  FileText,
  MessageSquareWarning,
  Sparkles,
} from "lucide-react";
import type { EvidenceItem } from "@/lib/types";

interface SourcePreviewPopoverProps {
  evidence: EvidenceItem;
  align?: "left" | "right" | "center";
  onOpenDrawer: (ev: EvidenceItem) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

function SourcePreviewPopover({
  evidence,
  align = "left",
  onOpenDrawer,
  onMouseEnter,
  onMouseLeave,
}: SourcePreviewPopoverProps) {
  const alignClass =
    align === "right"
      ? "right-0"
      : align === "center"
      ? "left-1/2 -translate-x-1/2"
      : "left-0";

  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`absolute bottom-full z-40 w-[min(370px,calc(100vw-32px))] pb-2.5 ${alignClass}`}
    >
      <div className="rounded-2xl bg-white p-4 text-left shadow-[0_14px_38px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.08]">
        {/* Top Meta Badges */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 font-semibold ${
                evidence.source === "zhihu"
                  ? "bg-[#EFF6FF] text-[#0066FF]"
                  : "bg-[#F5F5F7] text-[#6E6E73]"
              }`}
            >
              {evidence.source === "zhihu" ? "知乎实测" : "站外交叉验证"}
            </span>
            {evidence.isHiddenGem && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#0066FF] px-2 py-0.5 font-semibold text-white">
                <Sparkles className="h-2.5 w-2.5" /> 低赞好答
              </span>
            )}
            {evidence.verbatimVerified && (
              <span className="inline-flex items-center gap-0.5 text-[#15803D]">
                <CheckCircle2 className="h-3 w-3" /> 原文直出
              </span>
            )}
          </div>
          {evidence.editDate && (
            <span className="text-[#86868B]">{evidence.editDate}</span>
          )}
        </div>

        {/* Full Untruncated Title */}
        <h4 className="text-[13.5px] font-bold leading-snug text-[#1D1D1F]">
          {evidence.title}
        </h4>

        {/* Author & Stats */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#86868B]">
          <span className="font-medium text-[#424245]">
            @{evidence.authorName}
          </span>
          {evidence.voteUpCount !== undefined && (
            <span>· {evidence.voteUpCount} 赞</span>
          )}
          {evidence.commentCount !== undefined && (
            <span>· {evidence.commentCount} 评论</span>
          )}
        </div>

        {/* Verbatim Excerpt */}
        <p className="mt-2 line-clamp-4 rounded-xl bg-[#F5F5F7]/80 px-3 py-2 text-xs leading-relaxed text-[#424245]">
          {evidence.excerpt}
        </p>

        {evidence.commentCounterpoint && (
          <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-[#FFFBEB] px-3 py-2 text-[11px] leading-relaxed text-[#78350F]">
            <MessageSquareWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
            <span className="line-clamp-2">{evidence.commentCounterpoint}</span>
          </div>
        )}

        {/* Buffer Action Row: Read Full Drawer OR Jump to Source */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrawer(evidence);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[11px] font-medium text-[#424245] transition hover:bg-black/[0.08] hover:text-[#1D1D1F]"
          >
            <FileText className="h-3 w-3" />
            <span>看完整摘录</span>
          </button>

          <a
            href={evidence.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-full bg-[#0066FF] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#0052CC]"
          >
            <span>
              {evidence.source === "zhihu" ? "去知乎看原帖" : "打开站外原文"}
            </span>
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function SourceRowWithHover({
  evidence,
  align = "left",
  onOpenDrawer,
}: {
  evidence: EvidenceItem;
  align?: "left" | "right";
  onOpenDrawer: (ev: EvidenceItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleEnter = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const handleLeave = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setOpen(false), 140);
  };

  return (
    <div
      className="relative"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <div
        className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs transition ${
          open
            ? "bg-white shadow-xs ring-1 ring-[#0066FF]/30"
            : "bg-[#F5F5F7]/70 hover:bg-white hover:ring-1 hover:ring-black/[0.08]"
        }`}
      >
        <button
          type="button"
          onFocus={handleEnter}
          onClick={() => onOpenDrawer(evidence)}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                evidence.source === "zhihu"
                  ? "bg-[#EFF6FF] text-[#0066FF]"
                  : "bg-black/[0.06] text-[#6E6E73]"
              }`}
            >
              {evidence.source === "zhihu" ? "知乎" : "交叉验证"}
            </span>
            <span className="truncate font-semibold text-[#1D1D1F] hover:text-[#0066FF]">
              {evidence.title}
            </span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[#86868B]">
            @{evidence.authorName}
            {evidence.voteUpCount !== undefined
              ? ` · ${evidence.voteUpCount} 赞`
              : ""}
            {evidence.isHiddenGem ? " · 低赞好答" : ""}
            {evidence.editDate ? ` · ${evidence.editDate}` : ""}
          </div>
        </button>

        <a
          href={evidence.url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-full bg-white p-1.5 text-[#0066FF] ring-1 ring-black/[0.06] transition hover:bg-[#0066FF] hover:text-white"
          title={evidence.source === "zhihu" ? "去知乎看原帖" : "打开站外原文"}
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>

      {open && (
        <SourcePreviewPopover
          evidence={evidence}
          align={align}
          onOpenDrawer={(ev) => {
            setOpen(false);
            onOpenDrawer(ev);
          }}
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
        />
      )}
    </div>
  );
}

export function SourceChipWithHover({
  evidence,
  align = "left",
  onOpenDrawer,
}: {
  evidence: EvidenceItem;
  align?: "left" | "right" | "center";
  onOpenDrawer: (ev: EvidenceItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleEnter = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const handleLeave = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setOpen(false), 140);
  };

  return (
    <div
      className="relative inline-block"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <button
        type="button"
        onFocus={handleEnter}
        onClick={() => onOpenDrawer(evidence)}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
          evidence.source === "zhihu"
            ? "bg-[#EFF6FF] text-[#0052CC] hover:bg-[#0066FF] hover:text-white"
            : "bg-[#F5F5F7] text-[#424245] hover:bg-black/[0.08] hover:text-[#1D1D1F]"
        }`}
      >
        <span>@{evidence.authorName}</span>
        {evidence.source === "global" && (
          <span className="text-[10px] opacity-75">· 站外验证</span>
        )}
        {evidence.voteUpCount !== undefined && evidence.source === "zhihu" && (
          <span className="text-[11px] opacity-70">{evidence.voteUpCount}赞</span>
        )}
        {evidence.isHiddenGem && (
          <span className="rounded-full bg-[#0066FF] px-1.5 py-0.5 text-[10px] font-semibold text-white">
            低赞好答
          </span>
        )}
        {evidence.commentCounterpoint && (
          <MessageSquareWarning className="h-3 w-3 text-[#D97706]" />
        )}
      </button>

      {open && (
        <SourcePreviewPopover
          evidence={evidence}
          align={align}
          onOpenDrawer={(ev) => {
            setOpen(false);
            onOpenDrawer(ev);
          }}
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
        />
      )}
    </div>
  );
}
