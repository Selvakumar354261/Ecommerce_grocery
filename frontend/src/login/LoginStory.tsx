import { useEffect, useState } from "react";
import { useStill, usePaused } from "../festive/motion";

export type Slide = { lines: string[]; text: string };
export type Tile = { name: string; art: React.ReactNode };
const STAY = 5200;

/** Big headlines that slide over each other, line by line, above a row of tiles that never stops. */
export function LoginStory({ slides, tiles }: { slides: Slide[]; tiles: Tile[] }) {
  const [{ now, before }, show] = useState<{ now: number; before: number | null }>({ now: 0, before: null }), paused = usePaused(), still = useStill();
  const go = (n: number) => show((s) => (s.now === n ? s : { now: n, before: s.now }));
  useEffect(() => {
    if (paused || still) return;
    const timer = setTimeout(() => go((now + 1) % slides.length), STAY);
    return () => clearTimeout(timer);
  }, [now, paused, still, slides.length]);
  return (
    <aside className="login-story">
      <div className="story-slides">
        {slides.map((slide, n) => (n === now || n === before) && (
          <div key={n} className={n === now ? "in" : "out"} aria-hidden={n !== now}>
            <h2>{slide.lines.map((line, i) => <span key={line} className="line"><span style={{ animationDelay: `${(n === now ? 0.16 : 0) + i * 0.09}s` }}>{line}</span></span>)}</h2>
            <p>{slide.text}</p>
          </div>
        ))}
      </div>
      <div className="story-bars">
        {slides.map((slide, n) => <button key={n} type="button" aria-label={slide.lines.join(" ")} aria-current={n === now} className={n === now ? "on" : ""} onClick={() => go(n)}><i key={now === n ? "run" : "rest"} style={{ animationDuration: `${STAY}ms`, animationPlayState: paused ? "paused" : "running" }} /></button>)}
      </div>
      <div className={"story-tiles" + (paused ? " fx-paused" : "")} aria-hidden="true">
        <div>{[0, 1].map((copy) => <ul key={copy}>{tiles.map((tile) => <li key={tile.name}>{tile.art}<b>{tile.name}</b></li>)}</ul>)}</div>
      </div>
    </aside>
  );
}
