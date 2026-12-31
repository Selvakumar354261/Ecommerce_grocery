import { useRef, useState } from "react";

/** One column of a chart is active at a time, by pointer, tap or arrow keys. */
export function useColumns(count: number) {
  const [active, setActive] = useState<number | null>(null), focused = useRef<number | null>(null), nodes = useRef<(HTMLDivElement | null)[]>([]);
  function move(event: React.KeyboardEvent, index: number) {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 }[event.key];
    if (event.key === "Escape") setActive(null);
    if (next === undefined || next < 0 || next >= count) return;
    event.preventDefault(); nodes.current[next]?.focus();
  }
  return {
    active, leave: () => setActive(focused.current),
    column: (i: number) => ({
      ref: (node: HTMLDivElement | null) => { nodes.current[i] = node; }, role: "img", tabIndex: i === (active ?? count - 1) ? 0 : -1,
      onMouseEnter: () => setActive(i), onFocus: () => { focused.current = i; setActive(i); }, onBlur: () => { focused.current = null; setActive(null); }, onKeyDown: (e: React.KeyboardEvent) => move(e, i),
    }),
    /** Beside the active column, on the side with more room. */
    beside: (i: number) => (i < count / 2 ? { left: `calc(${((i + 1) / count) * 100}% + 4px)` } : { right: `calc(${((count - i) / count) * 100}% + 4px)` }),
  };
}
