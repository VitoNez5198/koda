import { CSSProperties, useLayoutEffect, useRef, useState } from "react";

interface MarqueeTextProps {
  text: string;
  className?: string;
  as?: "div" | "span" | "h1" | "h2";
}

export function MarqueeText({
  text,
  className = "",
  as = "div",
}: MarqueeTextProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const measure = () => {
      const diff = Math.ceil(content.scrollWidth - container.clientWidth);
      setOverflowPx(diff > 2 ? diff : 0);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [text]);

  const Tag = as;
  const active = overflowPx > 2;
  const style = active
    ? ({
        "--marquee-shift": `-${overflowPx + 8}px`,
        "--marquee-duration": `${Math.max(7, Math.min(18, overflowPx / 28 + 4.5)).toFixed(2)}s`,
      } as CSSProperties)
    : undefined;

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        containerRef.current = node;
      }}
      className={`${className} marquee-wrap ${active ? "marquee-wrap--active" : ""}`.trim()}
      style={style}
      title={active ? text : undefined}
    >
      <span ref={contentRef} className="marquee-content">
        {text}
      </span>
    </Tag>
  );
}
