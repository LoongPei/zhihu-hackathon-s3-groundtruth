"use client";

import {
  CheckCircle2,
  ExternalLink,
  MessageSquareWarning,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { EvidenceItem } from "@/lib/types";

interface EvidenceDrawerProps {
  evidence: EvidenceItem | null;
  onClose: () => void;
}

export function EvidenceDrawer({ evidence, onClose }: EvidenceDrawerProps) {
  if (!evidence) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl sm:rounded-l-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-black/[0.06] px-6 py-5">
          <div className="space-y-2 pr-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  evidence.source === "zhihu"
                    ? "bg-[#EFF6FF] text-[#0066FF]"
                    : "bg-[#F5F5F7] text-[#6E6E73]"
                }`}
              >
                {evidence.source === "zhihu" ? "知乎原文" : "站外来源"}
              </span>
              {evidence.isHiddenGem && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#0066FF] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Sparkles className="h-3 w-3" /> 低赞好答
                </span>
              )}
              {evidence.isFollowedAuthor && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                  <Star className="h-3 w-3" /> 你关注的答主
                </span>
              )}
            </div>
            <h3 className="text-base font-bold leading-snug text-[#1D1D1F]">
              {evidence.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F5F5F7] p-2 text-[#6E6E73] transition hover:bg-black/10 hover:text-[#1D1D1F]"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E6E73]">
            <span className="font-semibold text-[#1D1D1F]">
              @{evidence.authorName}
            </span>
            {evidence.voteUpCount !== undefined && (
              <span>{evidence.voteUpCount} 赞</span>
            )}
            {evidence.commentCount !== undefined && (
              <span>{evidence.commentCount} 评论</span>
            )}
            {evidence.editDate && <span>{evidence.editDate}</span>}
          </div>

          {evidence.isHiddenGem && evidence.hiddenGemReason && (
            <div className="rounded-2xl bg-[#EFF6FF] p-4 text-xs leading-relaxed text-[#003D99]">
              <div className="mb-1 font-semibold text-[#0066FF]">
                为什么推荐这条低赞回答
              </div>
              <p>{evidence.hiddenGemReason}</p>
            </div>
          )}

          <div>
            <blockquote className="whitespace-pre-wrap rounded-2xl bg-[#F5F5F7] p-4 text-sm leading-relaxed text-[#1D1D1F]">
              {evidence.excerpt}
            </blockquote>
            {evidence.verbatimVerified && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>原文直出，未经模型改写</span>
              </div>
            )}
          </div>

          {evidence.commentCounterpoint && (
            <div className="rounded-2xl bg-[#FFFBEB] p-4 text-xs leading-relaxed text-[#78350F]">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#B45309]">
                <MessageSquareWarning className="h-3.5 w-3.5" /> 评论区补充
              </div>
              <p>{evidence.commentCounterpoint}</p>
            </div>
          )}
        </div>

        <div className="border-t border-black/[0.06] px-6 py-4">
          <a
            href={evidence.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0066FF] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0052CC]"
          >
            <span>
              {evidence.source === "zhihu" ? "去知乎看原回答" : "打开原网页"}
            </span>
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
