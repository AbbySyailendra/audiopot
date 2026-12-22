import React, { useCallback, useRef, useState } from "react";

interface DualRangeSliderProps {
  min: number;
  max: number;
  startValue: number;
  endValue: number;
  minGap?: number;
  disabled?: boolean;
  onChange: (start: number, end: number) => void;
}

export const DualRangeSlider: React.FC<DualRangeSliderProps> = ({
  min,
  max,
  startValue,
  endValue,
  minGap = 0.5,
  disabled = false,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<"start" | "end" | null>(null);

  const safeSpan = Math.max(0.1, max - min);
  const startPct = Math.max(0, Math.min(100, ((startValue - min) / safeSpan) * 100));
  const endPct = Math.max(startPct, Math.min(100, ((endValue - min) / safeSpan) * 100));

  const clientXToValue = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return min;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Number((min + ratio * safeSpan).toFixed(2));
    },
    [min, safeSpan]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || max <= min) return;
    const target = e.target as HTMLElement;
    const handleAttr = target.dataset.handle as "start" | "end" | undefined;

    let active: "start" | "end";
    if (handleAttr === "start" || handleAttr === "end") {
      active = handleAttr;
    } else {
      const clickedVal = clientXToValue(e.clientX);
      const distStart = Math.abs(clickedVal - startValue);
      const distEnd = Math.abs(clickedVal - endValue);
      active = distStart <= distEnd ? "start" : "end";
      if (active === "start") {
        onChange(Math.min(endValue - minGap, clickedVal), endValue);
      } else {
        onChange(startValue, Math.max(startValue + minGap, clickedVal));
      }
    }

    setDraggingHandle(active);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHandle || disabled) return;
    const val = clientXToValue(e.clientX);
    if (draggingHandle === "start") {
      const nextStart = Math.max(min, Math.min(endValue - minGap, val));
      onChange(Number(nextStart.toFixed(2)), endValue);
    } else {
      const nextEnd = Math.min(max, Math.max(startValue + minGap, val));
      onChange(startValue, Number(nextEnd.toFixed(2)));
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingHandle) {
      setDraggingHandle(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
    }
  };

  const handleKeyDown = (handle: "start" | "end", e: React.KeyboardEvent) => {
    if (disabled) return;
    const step = e.shiftKey ? 2 : 0.5;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (handle === "start") {
        onChange(Math.max(min, Number((startValue - step).toFixed(2))), endValue);
      } else {
        onChange(startValue, Math.max(startValue + minGap, Number((endValue - step).toFixed(2))));
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (handle === "start") {
        onChange(Math.min(endValue - minGap, Number((startValue + step).toFixed(2))), endValue);
      } else {
        onChange(startValue, Math.min(max, Number((endValue + step).toFixed(2))));
      }
    }
  };

  return (
    <div
      ref={trackRef}
      onPointerDown={handleTrackPointerDown}
      onPointerMove={handleTrackPointerMove}
      onPointerUp={handleTrackPointerUp}
      onPointerCancel={handleTrackPointerUp}
      className={`relative h-8 flex items-center select-none touch-none ${
        disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
      }`}
    >
      {/* Background rail */}
      <div className="w-full h-2 rounded-full bg-white/10 relative overflow-hidden">
        {/* Selected active range */}
        <div
          className="absolute top-0 bottom-0 bg-blue-500/80"
          style={{
            left: `${startPct}%`,
            width: `${Math.max(0.5, endPct - startPct)}%`,
          }}
        />
      </div>

      {/* Left (Start) Handle */}
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Titik awal potongan video"
        aria-valuemin={min}
        aria-valuemax={Number((endValue - minGap).toFixed(2))}
        aria-valuenow={startValue}
        data-handle="start"
        onKeyDown={(e) => handleKeyDown("start", e)}
        style={{ left: `${startPct}%` }}
        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border-2 border-blue-500 shadow-md transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
          draggingHandle === "start" ? "scale-115" : "hover:scale-110"
        }`}
      />

      {/* Right (End) Handle */}
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Titik akhir potongan video"
        aria-valuemin={Number((startValue + minGap).toFixed(2))}
        aria-valuemax={max}
        aria-valuenow={endValue}
        data-handle="end"
        onKeyDown={(e) => handleKeyDown("end", e)}
        style={{ left: `${endPct}%` }}
        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border-2 border-blue-500 shadow-md transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
          draggingHandle === "end" ? "scale-115" : "hover:scale-110"
        }`}
      />
    </div>
  );
};
