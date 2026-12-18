import { useState } from "react";
import { formatTime } from "../data/mockLibrary";

interface MiniProgressBarProps {
  progressPct: number;
  durationSec: number;
  disabled: boolean;
  variant: "edge" | "bar";
  gradient?: boolean;
  onSeekRatio: (ratio: number) => void;
}

function ratioFromPointer(
  el: HTMLDivElement,
  clientX: number,
): number {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

export function MiniProgressBar({
  progressPct,
  durationSec,
  disabled,
  variant,
  gradient = false,
  onSeekRatio,
}: MiniProgressBarProps) {
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  const activeRatio = dragRatio ?? hoverRatio;
  const displayedPct =
    dragRatio !== null ? dragRatio * 100 : progressPct;

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const ratio = ratioFromPointer(event.currentTarget, event.clientX);
    setDragRatio(ratio);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const ratio = ratioFromPointer(event.currentTarget, event.clientX);
    setHoverRatio(ratio);
    if (dragRatio !== null) {
      setDragRatio(ratio);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRatio === null) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const ratio = ratioFromPointer(event.currentTarget, event.clientX);
    setDragRatio(null);
    onSeekRatio(ratio);
  };

  const handlePointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragRatio(null);
  };

  const handlePointerLeave = () => {
    if (dragRatio === null) {
      setHoverRatio(null);
    }
  };

  const tooltipLeftPct =
    activeRatio !== null ? Math.max(12, Math.min(88, activeRatio * 100)) : 0;

  return (
    <div
      data-no-drag
      className={`mp-progress-hit mp-progress-hit--${variant} ${
        dragRatio !== null ? "mp-progress-hit--dragging" : ""
      } ${disabled ? "mp-progress-hit--disabled" : ""}`}
      role="slider"
      aria-label="Progreso"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(displayedPct)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
    >
      {!disabled && activeRatio !== null && durationSec > 0 && (
        <span
          className="mp-progress-tooltip"
          style={{ left: `${tooltipLeftPct}%` }}
        >
          {formatTime(Math.round(activeRatio * durationSec))}
        </span>
      )}

      <div className="mp-progress-track">
        <div
          className={`mp-progress-fill ${gradient ? "mp-progress-fill--gradient" : ""}`}
          style={{ width: `${displayedPct}%` }}
        >
          <span className="mp-progress-thumb" />
        </div>
      </div>
    </div>
  );
}
