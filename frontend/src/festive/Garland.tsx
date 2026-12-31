import { useId } from "react";
import type { Scene } from "../lib/festivals";

const items: Record<string, React.ReactNode> = {
  star: <><circle r="26" fill="#fbbf24" opacity=".18" /><path d="M0 -18L5 -6L18 -5L8 3L11 16L0 9L-11 16L-8 3L-18 -5L-5 -6Z" fill="#fbbf24" /></>,
  lantern: <><circle r="28" fill="#fb923c" opacity=".2" /><path d="M-6 -20H6V-15H-6ZM-6 15H6V19H-6Z" fill="#fbbf24" /><path d="M-9 -15H9Q20 0 9 15H-9Q-20 0 -9 -15Z" fill="#f97316" /><path d="M0 -15V15M-9 -15Q-13 0 -9 15M9 -15Q13 0 9 15" stroke="#fde047" strokeWidth="1.500" fill="none" /><path d="M-5 19v12M0 19v15M5 19v12" stroke="#fbbf24" strokeWidth="2" /></>,
  marigold: <>{[-22, -8, 6].map((y, i) => <g key={y} transform={`translate(0 ${y})`}><circle r="11" fill={i % 2 ? "#fde047" : "#f97316"} /><circle r="6" fill={i % 2 ? "#facc15" : "#ea580c"} /></g>)}<path d="M0 16Q9 26 0 38Q-9 26 0 16Z" fill="#22a04a" /></>,
  crescent: <><circle r="26" fill="#fbbf24" opacity=".16" /><path d="M8 -15A16 16 0 1 0 8 15A12.500 12.500 0 1 1 8 -15Z" fill="#fcd34d" /><path d="M9 -5L11 -1L15 0L11 1L9 5L7 1L3 0L7 -1Z" fill="#fff7d6" /></>,
  flag: <><circle cy="-8" r="13" fill="#ff9933" /><circle cy="4" r="13" fill="#fff" /><circle cy="16" r="13" fill="#22a04a" /></>,
};
/** Left edge in percent and string length; the middle stays free for the greeting. */
const hung = [[2, 78], [10, 122], [19, 62], [28, 38], [72, 38], [81, 62], [90, 126], [97, 80]];

export function Garland({ scene, small = false }: { scene: Scene; small?: boolean }) {
  const id = useId();
  return (
    <div className={"fx-garland" + (small ? " small" : "")} aria-hidden="true">
      {!small && hung.map(([left, length], i) => (
        <svg key={left} viewBox="-30 0 60 180" style={{ left: `${left}%`, animationDelay: `${-i * 0.7}s` }}><path d={`M0 0V${length}`} stroke="#f5e2b0" strokeWidth="1.500" /><g transform={`translate(0 ${length + 16})`}>{items[scene.hang]}</g></svg>
      ))}
      <svg className="fx-row" width="100%" height="34">
        <pattern id={id} width="96" height="34" patternUnits="userSpaceOnUse">
          {scene.row === "leaves" && <><path d="M0 4H96" stroke="#f59e0b" strokeWidth="6" strokeDasharray="7 1" />{[8, 24, 40, 56, 72, 88].map((x, i) => (i % 3 === 2 ? <g key={x}><circle cx={x} cy="12" r="6" fill="#f97316" /><circle cx={x} cy="22" r="5" fill="#fde047" /></g> : <path key={x} d={`M${x} 5Q${x + 8} 18 ${x} 31Q${x - 8} 18 ${x} 5Z`} fill={i % 2 ? "#2f9e44" : "#4ab85c"} />))}</>}
          {scene.row === "bulbs" && <><path d="M0 4Q24 20 48 4Q72 20 96 4" fill="none" stroke="#14301f" strokeWidth="2" />{["#fbbf24", "#f87171", "#4ade80", "#60a5fa", "#f472b6", "#fbbf24"].map((c, i) => <ellipse key={i} cx={8 + i * 16} cy={[14, 18, 14, 14, 18, 14][i]} rx="4" ry="6" fill={c} />)}</>}
          {scene.row === "flags" && <><path d="M0 3H96" stroke="#fff" strokeWidth="2" />{(scene.hang === "flag" ? ["#ff9933", "#ffffff", "#22a04a"] : ["#f472b6", "#fde047", "#60a5fa"]).map((c, i) => <path key={c} d={`M${3 + i * 32} 3H${29 + i * 32}L${16 + i * 32} 28Z`} fill={c} />)}</>}
        </pattern>
        <rect width="100%" height="34" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}
