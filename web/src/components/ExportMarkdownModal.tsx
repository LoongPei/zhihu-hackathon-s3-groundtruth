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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col border border-[#111318]/20 bg-[#FDFCF9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ruler-ticks-top w-full opacity-60" />
        <div className="flex items-center justify-between border-b border-[#DAD6CB] px-6 py-4">
          <div>
            <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7B8291]">
              COMMUNITY CONTRIBUTION · 反哺知乎社区
            </div>
            <h3 className="mt-0.5 text-base font-bold text-[#111318]">
              导出带原文溯源的知乎实证复盘（Markdown）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-transparent p-1.5 text-[#7B8291] hover:border-[#DAD6CB] hover:bg-[#F6F5F0] hover:text-[#111318]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <pre className="font-mono-tech whitespace-pre-wrap border border-[#DAD6CB] bg-[#F6F5F0] p-4 text-xs leading-relaxed text-[#1D222B]">
            {markdown}
          </pre>
        </div>
        <div className="flex justify-end gap-3 border-t border-[#DAD6CB] bg-[#F6F5F0] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#DAD6CB] bg-white px-4 py-2 text-xs font-semibold text-[#4A5160] hover:border-[#111318] hover:text-[#111318]"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 bg-[#0052D9] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#111318]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" /> 已复制 Markdown
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> 一键复制全文
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
