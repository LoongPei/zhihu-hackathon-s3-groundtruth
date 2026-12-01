"use client";

import { useState } from "react";
import { Check, Copy, X } from "lucide-react";

interface ExportMarkdownModalProps {
  markdown: string | null;
  onClose: () => void;
}

export function ExportMarkdownModal({
  markdown,
  onClose,
}: ExportMarkdownModalProps) {
  const [copied, setCopied] = useState(false);
  if (!markdown) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-xl flex-col rounded-[28px] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-5">
          <div>
            <h3 className="text-base font-bold text-[#1D1D1F]">复制核验复盘</h3>
            <p className="mt-0.5 text-xs text-[#86868B]">
              已附带每条知乎原文链接，可直接存笔记或发到知乎讨论。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F5F5F7] p-2 text-[#6E6E73] hover:text-[#1D1D1F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <pre className="whitespace-pre-wrap rounded-2xl bg-[#F5F5F7] p-4 font-sans text-xs leading-relaxed text-[#1D1D1F]">
            {markdown}
          </pre>
        </div>
        <div className="flex justify-end gap-2 border-t border-black/[0.06] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-xs font-medium text-[#6E6E73] hover:bg-[#F5F5F7]"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0066FF] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0052CC]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" /> 已复制
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> 一键复制
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
