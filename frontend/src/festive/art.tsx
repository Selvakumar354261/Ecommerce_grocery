import { festivalOf } from "../lib/festivals";

const GOLD = "#fbbf24", CREAM = "#fff7e6", LEAF = "#22a04a";
const petalRing = (count: number, distance: number, rx: number, ry: number, fill: string) =>
  Array.from({ length: count }, (_, i) => <ellipse key={i} cx="60" cy={60 - distance} rx={rx} ry={ry} fill={fill} transform={`rotate(${(360 / count) * i} 60 60)`} />);

function Kalasam() {
  return (
    <>
      <path d="M60 40Q40 34 26 14Q50 14 60 40Q70 14 94 14Q80 34 60 40Z" fill={LEAF} />
      <path d="M60 44Q48 26 60 6Q72 26 60 44Z" fill="#15803d" />
      <path d="M46 34Q60 12 74 34Q74 48 60 48Q46 48 46 34Z" fill="#92501f" />
      <path d="M42 46H78L74 58Q96 66 94 86Q90 108 60 110Q30 108 26 86Q24 66 46 58Z" fill={GOLD} />
      <path d="M27 78H93M29 90H91" stroke="#b91c1c" strokeWidth="4" />
      <circle cx="60" cy="68" r="4" fill="#b91c1c" />
    </>
  );
}

function Balloon({ color, x = 60, y = 46, size = 1 }: { color: string; x?: number; y?: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M0 40Q-7 54 0 66" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".7" />
      <path d="M0 34L-5 42H5Z" fill={color} />
      <ellipse rx="27" ry="35" fill={color} />
      <path d="M-15 -8Q-14 -22 -5 -25" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".75" />
    </g>
  );
}

export const drawings: Record<string, () => React.ReactNode> = {
  pongal: () => (
    <>
      <path d="M14 110Q20 60 12 8M106 110Q100 60 108 8" fill="none" stroke="#4ca33f" strokeWidth="6" strokeLinecap="round" />
      <path d="M13 84H20M14 60H20M12 36H18M107 84H100M106 60H100M108 36H102" stroke="#1f6b2a" strokeWidth="2.5" />
      <path d="M12 10Q26 14 30 34M108 10Q94 14 90 34" fill="none" stroke={LEAF} strokeWidth="4" strokeLinecap="round" />
      <g className="festive-bob"><circle cx="44" cy="36" r="11" fill="#fff" /><circle cx="60" cy="27" r="14" fill="#fff" /><circle cx="76" cy="36" r="11" fill="#fff" /></g>
      <path d="M34 40H86L82 52H38Z" fill="#e0703a" />
      <path d="M38 52Q22 62 26 84Q32 108 60 109Q88 108 94 84Q98 62 82 52Z" fill="#b13d1c" />
      <path d="M26 72Q60 88 94 72" fill="none" stroke={CREAM} strokeWidth="5" />
      <circle cx="60" cy="95" r="4" fill={GOLD} />
    </>
  ),
  kalasam: Kalasam,
  diya: () => (
    <>
      <g className="festive-glow"><circle cx="60" cy="42" r="40" fill={GOLD} opacity=".12" /><circle cx="60" cy="42" r="29" fill={GOLD} opacity=".2" /></g>
      <g className="festive-flame"><path d="M60 8Q82 36 72 54Q60 68 48 54Q38 36 60 8Z" fill="#f97316" /><path d="M60 28Q71 44 66 55Q60 61 54 55Q49 44 60 28Z" fill="#fde047" /></g>
      <path d="M8 62Q60 74 112 62Q104 102 60 104Q16 102 8 62Z" fill="#c2571a" />
      <ellipse cx="60" cy="63" rx="52" ry="8" fill="#ea8a3c" />
      <path d="M22 80Q60 92 98 80" fill="none" stroke={GOLD} strokeWidth="4" strokeDasharray="2 7" strokeLinecap="round" />
    </>
  ),
  tree: () => (
    <>
      <rect x="53" y="94" width="14" height="18" fill="#7a4a21" />
      <path d="M60 14L84 46H74L94 72H82L104 98H16L38 72H26L46 46H36Z" fill="#1f9d4d" />
      <path d="M44 56Q62 66 78 56M34 84Q60 98 88 84" fill="none" stroke="#bbf7d0" strokeWidth="3" />
      <g className="festive-glow"><circle cx="54" cy="46" r="4" fill={GOLD} /><circle cx="70" cy="72" r="4.5" fill="#f87171" /><circle cx="46" cy="76" r="4.5" fill="#60a5fa" /><circle cx="84" cy="91" r="4" fill={GOLD} /></g>
      <path d="M60 2L64 12L75 12.500L66.500 19L69.500 29.500L60 23.500L50.500 29.500L53.500 19L45 12.500L56 12Z" fill="#fde047" />
    </>
  ),
  balloon: () => <><g className="festive-bob"><Balloon color="#f472b6" x={32} y={52} size={0.72} /></g><g className="festive-bob late"><Balloon color="#22d3ee" x={90} y={56} size={0.68} /></g><g className="festive-bob"><Balloon color="#f59e0b" y={42} /></g></>,
  lantern: () => (
    <g className="festive-swing">
      <path d="M60 0V16" stroke={GOLD} strokeWidth="3" /><circle cx="60" cy="18" r="5" fill="none" stroke={GOLD} strokeWidth="3" />
      <path d="M60 22Q82 32 86 46H34Q38 32 60 22Z" fill={GOLD} />
      <path d="M36 46H84L92 72L82 98H38L28 72Z" fill="#fef3c7" className="festive-glow" />
      <path d="M36 46H84L92 72L82 98H38L28 72ZM52 46L48 72L52 98M68 46L72 72L68 98" fill="none" stroke="#b7791f" strokeWidth="4" strokeLinejoin="round" />
      <rect x="34" y="98" width="52" height="8" rx="2" fill={GOLD} /><path d="M60 106V120" stroke={GOLD} strokeWidth="4" />
    </g>
  ),
  flower: () => <g className="festive-turn">{petalRing(12, 40, 11, 17, "#f97316")}{petalRing(10, 29, 10, 15, "#fde047")}{petalRing(8, 18, 8, 12, "#ec4899")}<circle cx="60" cy="60" r="11" fill={CREAM} /></g>,
  modak: () => (
    <>
      <path d="M10 100Q60 84 110 100Q60 122 10 100Z" fill={LEAF} />
      <path d="M60 10Q64 30 88 50Q108 74 90 98Q60 108 30 98Q12 74 32 50Q56 30 60 10Z" fill={CREAM} />
      <path d="M60 16V102M60 22Q40 56 44 101M60 22Q80 56 76 101" fill="none" stroke="#dcb98a" strokeWidth="3" />
    </>
  ),
  tricolour: () => <><g className="festive-bob"><Balloon color="#ff9933" x={30} y={50} size={0.78} /></g><g className="festive-bob"><Balloon color="#22a04a" x={90} y={50} size={0.78} /></g><g className="festive-bob late"><Balloon color="#ffffff" y={44} size={0.94} /></g></>,
  gift: () => (
    <>
      <g className="festive-bob"><path d="M60 38Q30 38 32 20Q40 6 60 38Q80 6 88 20Q90 38 60 38Z" fill="none" stroke={GOLD} strokeWidth="8" strokeLinejoin="round" /></g>
      <rect x="20" y="56" width="80" height="54" rx="4" fill="#f43f5e" /><rect x="12" y="38" width="96" height="20" rx="4" fill="#fb7185" />
      <path d="M52 38H68V110H52Z" fill={GOLD} />
    </>
  ),
};

export function FestivalArt({ id }: { id: string }) {
  const Drawing = drawings[festivalOf(id)?.art ?? "gift"];
  return <svg viewBox="0 0 120 120" className="festive-art" aria-hidden="true"><Drawing /></svg>;
}
