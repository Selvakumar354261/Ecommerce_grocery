import { useEffect, useRef, useState } from "react";
import { useStill } from "../festive/motion";

/** A number that runs up to its value, and on from the old one when it changes. Screen readers get only the final value. */
export function CountUp({ value, show = (n) => String(Math.round(n)) }: { value: number; show?: (n: number) => string }) {
  const still = useStill(), from = useRef(0), [now, setNow] = useState(still ? value : 0);
  useEffect(() => {
    const start = from.current;
    if (still || start === value) { from.current = value; setNow(value); return; }
    let frame = 0, begin = 0;
    const step = (time: number) => {
      begin ||= time;
      const part = Math.min(1, (time - begin) / 900), at = start + (value - start) * (1 - (1 - part) ** 4);
      from.current = part < 1 ? at : value; setNow(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A hidden tab draws no frames, so make sure the right number is there anyway.
    const done = window.setTimeout(() => { cancelAnimationFrame(frame); from.current = value; setNow(value); }, 1200);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(done); };
  }, [value, still]);
  return <><span aria-hidden="true" className="count-up">{show(now)}</span><span className="only-read">{show(value)}</span></>;
}
