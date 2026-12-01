"use client";

import {
  CheckCircle2,
  ExternalLink,
  MessageSquareWarning,
  ShieldCheck,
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
      className="fixed inset-0 z-50 flex justify-end bg-[#111318]/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-[#111318]/15 bg-[#FDFCF9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Precision Strip */}
        <div className="ruler-ticks-top w-full opacity-60" />

        <div className="flex items-start justify-between border-b border-[#DAD6CB] px-6 py-4">
          <div className="space-y-1.5 pr-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-mono-tech border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  evidence.source === "zhihu"
                    ? "border-[#0052D9]/30 bg-[#EDF3FE] text-[#0052D9]"
                    : "border-[#DAD6CB] bg-[#F6F5F0] text-[#4A5160]"
                }`}
              >
                {evidence.id} · {evidence.source === "zhihu" ? "ZHIHU FIRST-HAND" : "GLOBAL WEB"}
              </span>
              {evidence.verbatimVerified && (
                <span className="font-mono-tech inline-flex items-center gap-1 border border-[#0D7A5F]/30 bg-[#EAF6F1] px-2 py-0.5 text-[10px] font-semibold text-[#0A624C]">
                  <ShieldCheck className="h-3 w-3" /> 原文程序校验
                </span>
              )}
              {evidence.isHiddenGem && (
                <span className="font-mono-tech inline-flex items-center gap-1 border border-[#0052D9] bg-[#0052D9] px-2 py-0.5 text-[10px] font-semibold text-white">
                  <Sparkles className="h-3 w-3" /> 沧海遗珠
                </span>
              )}
              {evidence.isFollowedAuthor && (
                <span className="font-mono-tech inline-flex items-center gap-1 border border-[#B45309]/40 bg-[#FDF4E6] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                  <Star className="h-3 w-3" /> 你关注的答主
                </span>
              )}
            </div>
            <h3 className="text-base font-bold leading-snug text-[#111318]">
              {evidence.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-transparent p-1.5 text-[#7B8291] transition hover:border-[#DAD6CB] hover:bg-[#F6F5F0] hover:text-[#111318]"
            aria-label="关闭证据详情"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Metadata Grid */}
          <div className="grid grid-cols-2 gap-px border border-[#DAD6CB] bg-[#DAD6CB] text-xs">
            <div className="bg-[#F6F5F0] px-3 py-2">
              <div className="font-mono-tech text-[10px] text-[#7B8291]">AUTHOR</div>
              <div className="mt-0.5 font-semibold text-[#111318]">
                @{evidence.authorName}
              </div>
              {evidence.authorBadgeText && (
                <div className="text-[11px] text-[#4A5160]">
                  {evidence.authorBadgeText}
                </div>
              )}
            </div>
            <div className="bg-[#F6F5F0] px-3 py-2">
              <div className="font-mono-tech text-[10px] text-[#7B8291]">SIGNALS</div>
              <div className="font-mono-tech mt-0.5 text-[#111318]">
                {evidence.voteUpCount !== undefined ? `赞同 ${evidence.voteUpCount}` : "站外来源"}
                {evidence.commentCount !== undefined ? ` · 评 ${evidence.commentCount}` : ""}
              </div>
              <div className="font-mono-tech text-[11px] text-[#7B8291]">
                {evidence.authorityLevel ? `权威 L${evidence.authorityLevel}` : ""}
                {evidence.editDate ? ` · ${evidence.editDate}` : ""}
              </div>
            </div>
          </div>

          {evidence.isHiddenGem && evidence.hiddenGemReason && (
            <div className="border-l-2 border-[#0052D9] bg-[#EDF3FE]/70 px-4 py-3 text-xs leading-relaxed text-[#111318]">
              <div className="font-mono-tech mb-1 text-[10px] font-bold uppercase tracking-wider text-[#0052D9]">
                HIDDEN GEM DISCOVERY · 沧海遗珠打捞理由
              </div>
              <p>{evidence.hiddenGemReason}</p>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7B8291]">
                VERBATIM EXCERPT · 接口原文摘录
              </span>
              {evidence.rawCharCount && (
                <span className="font-mono-tech text-[10px] text-[#7B8291]">
                  原始长度 {evidence.rawCharCount} 字
                </span>
              )}
            </div>
            <blockquote className="whitespace-pre-wrap border border-[#DAD6CB] bg-white p-4 text-sm leading-relaxed text-[#1D222B]">
              {evidence.excerpt}
            </blockquote>
            {evidence.verbatimVerified && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#0D7A5F]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>摘录直接切自知乎开放平台接口原文，未经大模型二次篡改。</span>
              </div>
            )}
          </div>

          {evidence.commentCounterpoint && (
            <div className="border border-[#B45309]/30 bg-[#FDF4E6] p-4 text-sm text-[#78350F]">
              <div className="font-mono-tech mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
                <MessageSquareWarning className="h-3.5 w-3.5" /> COMMENT COUNTERPOINT · 精选评论区反杀 / 补丁
              </div>
              <p className="text-xs leading-relaxed">{evidence.commentCounterpoint}</p>
            </div>
          )}
        </div>

        <div className="border-t border-[#DAD6CB] bg-[#F6F5F0] px-6 py-4">
          <a
            href={evidence.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0052D9]"
          >
            <span>
              {evidence.source === "zhihu"
                ? "前往知乎查看原回答 / 支持答主"
                : "前往全网原始来源页"}
            </span>
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
