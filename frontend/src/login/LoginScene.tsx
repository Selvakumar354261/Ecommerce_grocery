import { memo, useEffect, useRef } from "react";
import { Stretch } from "../festive/Festive";
import { isPaused, usePaused } from "../festive/motion";
import { Auto, Picture, Scooter, Truck } from "../festive/pictures";

/* Every picture stands on the point 0,0 and grows upwards, like the festival pictures. */
function Mill() {
  return (
    <>
      <path d="M-84 -60V-150H-66V-60Z" fill="#b45309" /><path d="M-88 -150H-62V-142H-88Z" fill="#7c2d12" />
      <g className="fx-bob"><circle cx="-70" cy="-166" r="9" fill="#fff" opacity=".6" /><circle cx="-60" cy="-186" r="13" fill="#fff" opacity=".4" /><circle cx="-44" cy="-208" r="17" fill="#fff" opacity=".25" /></g>
      {[74, 112].map((x) => <g key={x}><path d={`M${x - 17} 0V-96H${x + 17}V0Z`} fill="#cbd5d1" /><path d={`M${x - 17} -96Q${x} -122 ${x + 17} -96Z`} fill="#94a8a0" /><path d={`M${x - 17} -24h34M${x - 17} -48h34M${x - 17} -72h34`} stroke="#94a8a0" strokeWidth="2.500" /></g>)}
      <path d="M-100 0V-66H56V0Z" fill="#fff4dc" /><path d="M-104 -66L-104 -94L-64 -66V-94L-24 -66V-94L16 -66V-94L60 -66Z" fill="#15803d" />
      <path d="M-94 -60H50V-40H-94Z" fill="#14532d" /><text x="-22" y="-45" textAnchor="middle" fontSize="14" fontWeight="800" fill="#fff">CHINNU RICE MILL</text>
      <path d="M-36 0V-32H-8V0Z" fill="#7a4a21" />{[-84, -62, 8, 30].map((x) => <path key={x} d={`M${x} -30h14v16h-14z`} fill="#ffd76a" />)}
    </>
  );
}
/** The empty ring keeps the middle of the three blades on the hub while they turn. */
function Turbine({ slow = false }: { slow?: boolean }) {
  return <><path d="M-4 0L-2 -150H2L4 0Z" fill="#f1f5f4" /><g transform="translate(0 -150)"><g className={"login-blades" + (slow ? " slow" : "")}><circle r="62" fill="none" />{[0, 120, 240].map((r) => <path key={r} d="M-3 0Q-7 -20 0 -62Q5 -20 3 0Z" fill="#fff" transform={`rotate(${r})`} />)}</g><circle r="5" fill="#cbd5d1" /></g></>;
}
function Cow({ patch = "#8a4f2a" }: { patch?: string }) {
  return (
    <>
      <path d="M-30 -26V0M-20 -26V0M16 -26V0M26 -26V0" stroke="#e8dfd0" strokeWidth="6" /><path d="M-36 -44Q-46 -34 -42 -16" fill="none" stroke="#e8dfd0" strokeWidth="3" strokeLinecap="round" />
      <rect x="-38" y="-52" width="70" height="32" rx="14" fill="#fffaf0" /><path d="M-24 -52q14 -2 16 10q-8 12 -20 4zM8 -50q14 2 12 14q-12 6 -14 -4z" fill={patch} /><path d="M4 -21q8 7 14 0z" fill="#f4b6a6" />
      <g className="login-graze"><path d="M24 -48L44 -66L52 -54L32 -34Z" fill="#fffaf0" /><path d="M38 -70h18q8 6 8 16q-6 8 -14 2q-10 -4 -12 -18z" fill="#fffaf0" /><path d="M58 -58q8 0 7 6q-6 6 -13 1z" fill="#f4b6a6" /><circle cx="51" cy="-62" r="2" fill="#1c1917" /><path d="M40 -70q-4 -8 2 -12M50 -71q2 -8 8 -9" fill="none" stroke="#a8a29e" strokeWidth="3" strokeLinecap="round" /><path d="M38 -66l-9 -3l8 9z" fill={patch} /></g>
    </>
  );
}
const Hay = () => <><path d="M-30 0Q-32 -34 0 -46Q32 -34 30 0Z" fill="#e9b949" /><path d="M-18 -4Q-18 -26 -4 -40M0 -4V-42M18 -4Q18 -26 4 -40" stroke="#c4922a" strokeWidth="2.500" fill="none" /></>;
const Paddy = ({ from, to, y }: { from: number; to: number; y: number }) => <path d={Array.from({ length: Math.floor((to - from) / 15) }, (_, i) => `M${from + i * 15} ${y + (i % 2) * 9}q-2 -9 -6 -12m6 12v-15m0 15q2 -9 6 -12`).join("")} fill="none" stroke="#d6d94a" strokeWidth="2.500" strokeLinecap="round" />;

const at = (x: number, y: number, size: number, picture: React.ReactNode) => <g transform={`translate(${x} ${y}) scale(${size})`}>{picture}</g>;
/** Stretches of countryside, 1600 wide; three in a row move without a visible seam. */
export const Far = memo(function Far({ color }: { color: string }) {
  return <svg viewBox="0 0 1600 300">{at(150, 150, 0.7, <Turbine />)}{at(250, 160, 0.52, <Turbine slow />)}{at(1010, 150, 0.62, <Turbine slow />)}{at(1420, 160, 0.72, <Turbine />)}<path d="M0 160Q200 100 400 150T800 150T1200 150Q1400 200 1600 160V300H0Z" fill={color} />{at(620, 178, 0.95, <Mill />)}{[470, 800, 1180, 1270].map((x) => <g key={x}>{at(x, 176, 0.5, <Picture name="palm" />)}</g>)}</svg>;
});
export const Near = memo(function Near({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 1600 300">
      <path d="M0 170Q200 120 400 165T800 165T1200 165Q1400 210 1600 170V300H0Z" fill={color} />
      <Paddy from={60} to={330} y={184} /><Paddy from={880} to={1160} y={176} />
      {at(400, 182, 0.62, <Picture name="hut" />)}{at(490, 190, 0.6, <Picture name="banana" />)}{at(590, 178, 0.75, <Cow />)}{at(690, 184, 0.62, <Cow patch="#292524" />)}{at(760, 184, 0.7, <Hay />)}{at(815, 186, 0.5, <Hay />)}
      {at(1210, 192, 0.6, <Picture name="cane" />)}{at(1290, 196, 0.66, <Picture name="palm" />)}{at(1380, 200, 0.7, <Cow patch="#b45309" />)}{at(1490, 198, 0.56, <Picture name="home" />)}
    </svg>
  );
});

export function Balloon({ colors, name }: { colors: [string, string]; name?: string }) {
  return (
    <svg viewBox="0 0 120 170">
      <path d="M36 98L48 132M84 98L72 132M60 104V132" stroke="#8a5a2b" strokeWidth="2" /><path d="M60 4Q114 6 112 56Q108 90 78 106H42Q12 90 8 56Q6 6 60 4Z" fill={colors[0]} /><path d="M60 4Q84 20 84 56Q82 90 70 106H50Q38 90 36 56Q36 20 60 4Z" fill={colors[1]} /><path d="M60 4Q68 20 68 56Q67 90 62 106H58Q53 90 52 56Q52 20 60 4Z" fill={colors[0]} />
      {name && <><path d="M9 46Q60 60 111 46L111 68Q60 82 9 68Z" fill="#14532d" /><text x="60" y="71" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff">{name}</text></>}
      <path d="M50 128q-2 -12 4 -16q8 3 13 0q5 6 3 16z" fill="#fff7e6" stroke="#b7791f" /><path d="M44 130H76L72 154H48Z" fill="#b7791f" /><path d="M45 137H75M47 146H73" stroke="#8a5a2b" strokeWidth="2" />
    </svg>
  );
}
export const Cloud = () => <svg viewBox="0 0 160 70"><path d="M22 66a20 20 0 0 1 4 -40a32 32 0 0 1 60 -8a25 25 0 0 1 40 20a15 15 0 0 1 6 28z" fill="#fff" /></svg>;

export const land = { day: { far: "#a5dab0", near: "#7fc890", street: { hills: ["#5cad72", "#2b2a2e"], street: ["palm", "banana"] } }, night: { far: "#16463f", near: "#155239", street: { hills: ["#1c6440", "#2b2a2e"], street: ["palm", "banana"] } } } as const;

/** The whole page behind the sign-in card: sky, countryside, and the shop street driving past. */
export const LoginScene = memo(function LoginScene({ night = false }: { night?: boolean }) {
  const { far, near, street } = land[night ? "night" : "day"];
  return (
    <div className={"login-scene" + (night ? " night" : "") + (usePaused() ? " fx-paused" : "")} aria-hidden="true">
      <div data-depth="6">
        {night ? <>
          <svg className="login-stars" viewBox="0 0 1440 500" preserveAspectRatio="xMidYMin slice">{Array.from({ length: 80 }, (_, i) => i % 6 > 0 && <circle key={i} cx={(i * 211) % 1440} cy={(i * 97) % 420} r={i % 4 ? 1.2 : 2.2} fill="#fff" opacity=".8" />)}</svg>
          {Array.from({ length: 10 }, (_, n) => <i key={n} className="login-twinkle" style={{ left: `${(n * 29 + 6) % 100}%`, top: `${(n * 17 + 4) % 50}%`, animationDelay: `${-n * 0.7}s` }} />)}
          <svg className="login-orb" viewBox="-100 -100 200 200"><circle r="96" fill="#fff6d8" opacity=".08" /><circle r="70" fill="#fff6d8" opacity=".12" className="fx-glow" /><circle r="46" fill="#fff6d8" /><circle cx="-14" cy="-10" r="8" fill="#e8dcae" /><circle cx="15" cy="13" r="11" fill="#e8dcae" /></svg>
          <i className="login-star" /><i className="login-star late" />
        </> : <svg className="login-orb" viewBox="-100 -100 200 200"><circle r="92" fill="#ffe27a" opacity=".25" /><g className="login-rays"><circle r="90" fill="none" />{Array.from({ length: 14 }, (_, n) => <path key={n} d="M-5 -58L0 -84L5 -58Z" fill="#fbbf24" transform={`rotate(${(n * 360) / 14})`} />)}</g><circle r="48" fill="#fcd34d" /></svg>}
        {[0, 1, 2, 3].map((n) => <div key={n} className={"login-cloud c" + n}><Cloud /></div>)}
      </div>
      <div data-depth="16">
        <div className="login-balloon one"><Balloon colors={["#16a34a", "#fde047"]} name="CHINNU" /></div>
        <div className="login-balloon two"><Balloon colors={["#f97316", "#fff7e6"]} /></div>
        {!night && <svg className="login-birds" viewBox="0 0 150 60"><g fill="none" stroke="#14532d" strokeWidth="3" strokeLinecap="round" opacity=".7">{[[20, 34, 1], [58, 18, 0.8], [66, 44, 0.7], [104, 28, 0.9]].map(([x, y, s]) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><path className="fx-flap" d="M-14 -5Q-6 -9 0 0Q6 -9 14 -5" /></g>)}</g></svg>}
      </div>
      <div className="login-land far" data-depth="10"><div className="fx-road">{[0, 1, 2].map((i) => <Far key={i} color={far} />)}</div></div>
      <div className="login-land near" data-depth="18"><div className="fx-road">{[0, 1, 2].map((i) => <Near key={i} color={near} />)}</div></div>
      <div className="fx-box"><div className="fx-street">
        <div className="fx-road">{[0, 1, 2].map((i) => <Stretch key={i} scene={street} pictures />)}</div>
        <svg className="fx-vehicle one" viewBox="-110 -110 260 114"><Truck /></svg>
        <svg className="fx-vehicle two" viewBox="-116 -136 172 140"><Scooter /></svg>
        <svg className="fx-vehicle three" viewBox="-60 -90 120 94"><Auto /></svg>
      </div></div>
      {Array.from({ length: 14 }, (_, n) => <i key={n} className={night ? "login-firefly" : "login-leaf"} style={{ left: `${(n * 37 + 4) % 100}%`, top: night ? `${46 + ((n * 23) % 40)}%` : undefined, animationDelay: `${-n * 1.7}s`, animationDuration: `${(night ? 5 : 13) + (n % 5)}s` }} />)}
    </div>
  );
});

/** Things nearer to you move a little more when the mouse moves; the shopkeeper's eyes follow it too. */
export function useDepth() {
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm.matches || isPaused()) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const x = (e.clientX / innerWidth) * 2 - 1, y = (e.clientY / innerHeight) * 2 - 1;
        page.current?.querySelectorAll<HTMLElement>("[data-depth]").forEach((el) => { const far = Number(el.dataset.depth); el.style.transform = `translate(${-x * far}px, ${-y * far * 0.3}px)`; });
      });
    };
    window.addEventListener("pointermove", move);
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);
  return page;
}

export type Mood = "happy" | "sad" | "hide" | "peek" | "busy" | "calm";
/** The shopkeeper on top of the card. Reads along as you type and looks away from a password. */
export function Shopkeeper({ mood, look }: { mood: Mood; look: number | null }) {
  const eye = look === null ? undefined : { transform: `translate(${(Math.min(1, look) * 2 - 1) * 3}px, 3px)` };
  return (
    <svg className={"login-friend " + mood + (usePaused() ? " fx-paused" : "")} viewBox="28 -14 144 144" aria-hidden="true">
      <g className="friend-body">
        <path d="M42 130Q44 92 84 88H116Q156 92 158 130Z" fill="#fbbf24" /><path d="M78 88H122V130H78Z" fill="#15803d" /><path d="M86 80H114V92Q100 102 86 92Z" fill="#7a4426" />
        <g className="friend-head">
          <circle cx="65" cy="58" r="8" fill="#8a4f2a" /><circle cx="135" cy="58" r="8" fill="#8a4f2a" /><path d="M66 44Q66 20 100 20T134 44V62Q132 92 100 92T66 62Z" fill="#9a5b33" />
          <path d="M66 48Q64 30 74 28H126Q136 30 134 48L128 38H72Z" fill="#1c1917" /><path d="M64 38Q62 6 100 6T136 38Q100 28 64 38Z" fill="#15803d" /><path d="M62 38Q100 24 138 38Q140 45 134 44Q100 34 66 44Q60 45 62 38Z" fill="#14532d" /><text x="100" y="25" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">CHINNU</text>
          <g className="friend-brows" fill="none" stroke="#1c1917" strokeWidth="3" strokeLinecap="round"><path className="left" d="M76 48Q84 43 91 47" /><path className="right" d="M109 47Q116 43 124 48" /></g>
          <g className="friend-eyes"><circle cx="84" cy="59" r="8.500" fill="#fff" /><circle cx="116" cy="59" r="8.500" fill="#fff" /><g data-depth="-1.600"><g className="friend-pupils" style={eye}><circle cx="84" cy="59" r="4.300" fill="#1c1917" /><circle cx="116" cy="59" r="4.300" fill="#1c1917" /><circle cx="85.500" cy="57.500" r="1.300" fill="#fff" /><circle cx="117.500" cy="57.500" r="1.300" fill="#fff" /></g></g></g>
          <circle cx="74" cy="71" r="5" fill="#e2725b" opacity=".45" /><circle cx="126" cy="71" r="5" fill="#e2725b" opacity=".45" /><path d="M97 66Q100 71 104 67" fill="none" stroke="#6b3a1c" strokeWidth="2.500" strokeLinecap="round" />
          {mood === "sad" ? <path d="M90 84Q100 75 110 84" fill="none" stroke="#4a1c0c" strokeWidth="3" strokeLinecap="round" /> : mood === "busy" || mood === "hide" ? <ellipse cx="100" cy="80" rx="5" ry="4" fill="#4a1c0c" /> : <path d={mood === "happy" ? "M86 75Q100 78 114 75Q111 90 100 90T86 75Z" : "M89 76Q100 79 111 76Q108 86 100 86T89 76Z"} fill="#fff" stroke="#4a1c0c" strokeWidth="2" />}
        </g>
      </g>
      {["left", "right"].map((side) => <g key={side} className={"friend-arm " + side}><g className="friend-hand"><path d={side === "left" ? "M46 112L38 190" : "M154 112L162 190"} stroke="#fbbf24" strokeWidth="19" strokeLinecap="round" /><circle cx={side === "left" ? 47 : 153} cy="106" r="12.500" fill="#a9683c" stroke="#7a4426" strokeWidth="1.500" /><path d={side === "left" ? "M41 104v-9M47 103v-11M53 104v-9" : "M147 104v-9M153 103v-11M159 104v-9"} stroke="#a9683c" strokeWidth="6" strokeLinecap="round" /></g></g>)}
    </svg>
  );
}
