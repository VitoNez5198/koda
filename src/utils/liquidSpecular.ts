import type { PointerEvent } from "react";

const rafMap = new WeakMap<HTMLElement, number>();

export function handleLiquidPointerMove(event: PointerEvent<HTMLElement>): void {
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const xPct = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
  const yPct = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));

  const pending = rafMap.get(el);
  if (pending !== undefined) {
    cancelAnimationFrame(pending);
  }

  const id = requestAnimationFrame(() => {
    el.style.setProperty("--lg-x", `${xPct.toFixed(1)}%`);
    el.style.setProperty("--lg-y", `${yPct.toFixed(1)}%`);
    el.style.setProperty("--lg-o", "1");
    rafMap.delete(el);
  });

  rafMap.set(el, id);
}

export function handleLiquidPointerLeave(event: PointerEvent<HTMLElement>): void {
  const el = event.currentTarget;
  const pending = rafMap.get(el);
  if (pending !== undefined) {
    cancelAnimationFrame(pending);
    rafMap.delete(el);
  }
  el.style.setProperty("--lg-o", "0");
}
