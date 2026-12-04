"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Flame, PenLine, RefreshCw, Sparkles } from "lucide-react";
import type { HotListItem } from "@/lib/types";

interface HotTopicsBarProps {
  items: HotListItem[];
  onVerify: (item: HotListItem) => void;
  onFillInput: (item: HotListItem) => void;
}

const PAGE_SIZE = 3;
const AUTO_ROTATE_MS = 8000;

function cleanSummary(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/\[(?:图片|视频)\]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function HotTopicsBar({
  items,
  onVerify,
  onFillInput,
}: HotTopicsBarProps) {
  const [page, setPage] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [isAreaHovered, setIsAreaHovered] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = page % totalPages;

  // Gentle auto-rotation; automatically pauses whenever hovered or previewing
  useEffect(() => {
    if (totalPages <= 1 || isAreaHovered || hoveredIdx !== null) return;
    const timer = setInterval(() => {
      setPage((p) => (p + 1) % totalPages);
    }, AUTO_ROTATE_MS);
    return () => clearInterval(timer);
  }, [totalPages, isAreaHovered, hoveredIdx]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (items.length === 0) return null;

  const startIndex = safePage * PAGE_SIZE;
  const visibleItems = items.slice(startIndex, startIndex + PAGE_SIZE);

  const handleManualNext = () => {
    setHoveredIdx(null);
    setPage((p) => (p + 1) % totalPages);
    setIsSpinning(true);
    setTimeout(() => setIsSpinning(false), 360);
  };

  const openHover = (idx: number) => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHoveredIdx(idx);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setHoveredIdx(null);
    }, 140);
  };

  return (
    <div
      className="mt-7 flex flex-wrap items-center justify-center gap-2"
      onMouseEnter={() => setIsAreaHovered(true)}
      onMouseLeave={() => {
        setIsAreaHovered(false);
        scheduleClose();
      }}
    >
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#86868B]">
        <Flame className="h-3.5 w-3.5 text-[#E11D48]" /> 热榜：
      </span>

      {visibleItems.map((item, slotIdx) => {
        const rank = startIndex + slotIdx + 1;
        const isOpen = hoveredIdx === slotIdx;
        const summary = cleanSummary(item.summary);

        // Keep popover cleanly inside viewport on left/middle/right pill
        const popoverAlign =
          slotIdx === 0
            ? "left-0"
            : slotIdx === visibleItems.length - 1
            ? "right-0"
            : "left-1/2 -translate-x-1/2";

        return (
          <div
            key={`${safePage}-${rank}`}
            className="relative"
            onMouseEnter={() => openHover(slotIdx)}
            onMouseLeave={scheduleClose}
          >
            <button
              type="button"
              onFocus={() => openHover(slotIdx)}
              onClick={() => onVerify(item)}
              className={`block max-w-[158px] truncate rounded-full px-3 py-1 text-xs transition ${
                isOpen
                  ? "bg-white text-[#0066FF] shadow-xs ring-1 ring-[#0066FF]/35"
                  : "bg-white/80 text-[#6E6E73] ring-1 ring-black/[0.06] hover:bg-white hover:text-[#0066FF]"
              }`}
            >
              {item.title}
            </button>

            {/* Hover Preview Card (full title + summary + buffer actions) */}
            {isOpen && (
              <div
                onMouseEnter={() => openHover(slotIdx)}
                onMouseLeave={scheduleClose}
                className={`absolute bottom-full z-40 w-[min(360px,calc(100vw-32px))] pb-2.5 ${popoverAlign}`}
              >
                <div className="rounded-2xl bg-white p-4 text-left shadow-[0_14px_38px_rgba(0,0,0,0.13)] ring-1 ring-black/[0.08]">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1F2] px-2 py-0.5 font-semibold text-[#BE123C]">
                      <Flame className="h-3 w-3" /> 知乎热榜 #{rank}
                    </span>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-0.5 text-[#86868B] transition hover:text-[#0066FF]"
                    >
                      <span>去知乎看原帖</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>

                  <h4 className="text-[13.5px] font-bold leading-snug text-[#1D1D1F]">
                    {item.title}
                  </h4>

                  {summary && (
                    <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#6E6E73]">
                      {summary}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setHoveredIdx(null);
                        onFillInput(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[11px] font-medium text-[#424245] transition hover:bg-black/[0.08] hover:text-[#1D1D1F]"
                    >
                      <PenLine className="h-3 w-3" />
                      <span>填入输入框</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setHoveredIdx(null);
                        onVerify(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#0066FF] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#0052CC]"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>用真尺验一验</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Manual Shuffle / Refresh Button */}
      {totalPages > 1 && (
        <button
          type="button"
          onClick={handleManualNext}
          title={`换一批热榜（第 ${safePage + 1} / ${totalPages} 组，每 8 秒自动切换）`}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#86868B] transition hover:bg-white hover:text-[#1D1D1F]"
        >
          <RefreshCw
            className={`h-3 w-3 transition-transform duration-300 ${
              isSpinning ? "rotate-180" : ""
            }`}
          />
          <span>换一批</span>
          <span className="text-[10.5px] tabular-nums text-[#A1A1A6]">
            {safePage + 1}/{totalPages}
          </span>
        </button>
      )}
    </div>
  );
}
