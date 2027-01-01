import { memo, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import PauseRounded from "@mui/icons-material/PauseRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import { festivalOf, greetingLines, speeds, type Current, type Scene } from "../lib/festivals";
import { FestivalArt } from "./art";
import { Garland } from "./Garland";
import { isPaused, setPaused, useFestival, usePaused, useStill } from "./motion";
import { startParticles } from "./particles";
import { Auto, Flyer, Picture, Pictures, Scooter, ShopFront, Truck } from "./pictures";
import "./festive.css";

const rateOf = (f: Current) => ({ "--fx-rate": speeds.find((s) => s.id === f.speed)!.rate }) as React.CSSProperties;

function Particles({ festival, area, preview }: { festival: Current; area: "scene" | "page"; preview: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useStill();
  const { id, effects, piece, amount, speed } = festival, key = JSON.stringify([id, effects, piece, amount, speed]);
  useEffect(() => {
    if (still || !canvas.current) return;
    return startParticles(canvas.current, festival, area, isPaused, preview ? canvas.current.parentElement! : window, preview);
    // The key holds everything the canvas uses; typing a greeting must not restart it.
  }, [key, still, area, preview]);
  return still ? null : <canvas ref={canvas} className={"fx-canvas " + area} aria-hidden="true" />;
}

export function PauseButton() {
  const paused = usePaused();
  return useStill() ? null : <button type="button" className="fx-pause" aria-label={paused ? "Play animations" : "Pause animations"} title={paused ? "Play animations" : "Pause animations"} onClick={() => setPaused(!paused)}>{paused ? <PlayArrowRounded /> : <PauseRounded />}</button>;
}

export const Backdrop = memo(function Backdrop({ scene, pictures }: { scene: Scene; pictures: boolean }) {
  return (
    <svg className="fx-backdrop" viewBox="0 0 1440 384" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {scene.stars && Array.from({ length: 70 }, (_, i) => <circle key={i} className={i % 5 ? undefined : "fx-glow"} cx={(i * 211) % 1440} cy={(i * 67) % 230} r={i % 4 ? 1.1 : 2} fill="#fff" opacity=".8" />)}
      {scene.orb === "moon" && <><circle cx="1070" cy="108" r="104" fill="#fff" opacity=".07" /><circle cx="1070" cy="108" r="74" fill="#fff" opacity=".09" /><circle cx="1070" cy="108" r="46" fill="#fff6d8" /><circle cx="1056" cy="98" r="8" fill="#e8dcae" /><circle cx="1086" cy="122" r="11" fill="#e8dcae" /></>}
      {scene.orb === "sun" && <><circle cx="1000" cy="252" r="120" fill="#fff3b0" opacity=".16" className="fx-glow" /><circle cx="1000" cy="252" r="84" fill="#fff3b0" opacity=".25" /><circle cx="1000" cy="252" r="56" fill="#ffe27a" /></>}
      <path d="M0 292Q190 228 420 286T860 292T1240 262Q1360 262 1440 288V368H0Z" fill={scene.hills[0]} />
      {pictures && <Pictures list={scene.pictures.filter((x) => x[0] === "skyline")} />}
      <path d="M0 340Q240 310 520 348T1010 356T1440 332V384H0Z" fill={scene.hills[1]} />
      {pictures && <Pictures list={scene.pictures.filter((x) => x[0] !== "skyline")} />}
    </svg>
  );
});

/** The banner on the shop home page: a whole scene, or a small strip. */
export function FestivalBanner({ festival, preview = false }: { festival: Current; preview?: boolean }) {
  const { scene } = festivalOf(festival.id)!, on = festival.effects, small = festival.banner === "small", lines = greetingLines(festival.greeting), [top, middle, low] = scene.sky;
  // Heights are rarely whole pixels, so only the front ground may touch the lower edge; anything behind it would show as a line.
  return (
    <section className={"fx-box" + (usePaused() ? " fx-paused" : "")} style={rateOf(festival)} aria-label={festivalOf(festival.id)!.name}>
      <div className={"fx-scene" + (small ? " small" : "")} style={{ background: small ? `linear-gradient(100deg, ${top}, ${middle}, ${top}) no-repeat ${top}` : `linear-gradient(${top}, ${middle} 56%, ${low} 96%, ${scene.hills[1]} 96%) no-repeat ${scene.hills[1]}` }}>
        {!small && <Backdrop scene={scene} pictures={on.includes("pictures")} />}
        {small && on.includes("pictures") && <><FestivalArt id={festival.id} /><FestivalArt id={festival.id} /></>}
        {on.includes("garland") && <Garland scene={scene} small={small} />}
        <Particles festival={festival} area="scene" preview={preview} />
        {lines.length > 0 && <h2>{lines.map((x, i) => <span key={i}>{x}</span>)}</h2>}
      </div>
    </section>
  );
}

const shops = [["CHINNU", "#15803d"], ["OIL", "#b45309"], ["RICE", "#b91c1c"], ["NUTS", "#7c3aed"], ["CATTLE FEED", "#1d4ed8"]];
/** One stretch of the street, 1700 wide; three in a row move without a visible seam. */
export const Stretch = memo(function Stretch({ scene, pictures }: { scene: { hills: readonly string[]; street: readonly string[] }; pictures: boolean }) {
  return (
    <svg viewBox="0 0 1700 215">
      <path d="M0 150Q210 108 425 146T850 146T1275 146T1700 150V190H0Z" fill={scene.hills[0]} /><path d="M0 176H1700V190H0Z" fill="#c9c2b6" />
      {pictures && shops.map((_, i) => <g key={i} transform={`translate(${212 + i * 340} 178) scale(${scene.street[i % 2] === "palm" || scene.street[i % 2] === "flag" ? 0.72 : 0.66})`}><Picture name={scene.street[i % 2]} /></g>)}
      {shops.map(([name, color], i) => <g key={name} transform={`translate(${95 + i * 340} 178)`}><ShopFront name={name} color={color} width={i % 2 ? 136 : 164} /></g>)}
      {shops.map((_, i) => <g key={i} transform={`translate(${290 + i * 340} 182)`}><path d="M0 0V-138" stroke="#292524" strokeWidth="6" /><circle cy="-146" r="24" fill="#fde68a" opacity=".28" /><circle cy="-146" r="9" fill="#fff3b0" /></g>)}
      <g className="fx-glow">{shops.map((_, i) => Array.from({ length: 17 }, (_, n) => { const t = (n + 0.5) / 17, x = (290 + i * 340 + t * 340) % 1700; return <circle key={`${i}-${n}`} cx={x} cy={30 + 4 * 11 * t * (1 - t)} r="4.500" fill={["#f87171", "#fbbf24", "#4ade80", "#60a5fa"][n % 4]} />; }))}</g>
      <path d="M0 186H1700V215H0Z" fill="#2b2a2e" /><path d="M0 200H1700" stroke="#e7e5e4" strokeWidth="3" strokeDasharray="42 26" />
    </svg>
  );
});

/** Moving shop street for the bottom of the page. */
export function FestivalStreet({ festival }: { festival: Current }) {
  const { scene } = festivalOf(festival.id)!, pictures = festival.effects.includes("pictures"), [top, middle] = scene.sky;
  return (
    <div className={"fx-box" + (usePaused() ? " fx-paused" : "")} style={rateOf(festival)} aria-hidden="true">
      <div className="fx-street" style={{ background: `linear-gradient(${top}, ${middle} 80%, #2b2a2e 96%) no-repeat #2b2a2e` }}>
        {pictures && <Flyer kind={scene.flying} />}
        <div className="fx-road">{[0, 1, 2].map((i) => <Stretch key={i} scene={scene} pictures={pictures} />)}</div>
        <svg className="fx-vehicle one" viewBox="-110 -110 260 114"><Truck load={festival.id === "christmas" ? "tree" : undefined} /></svg>
        <svg className="fx-vehicle two" viewBox="-116 -136 172 140"><Scooter santa={festival.id === "christmas"} /></svg>
        <svg className="fx-vehicle three" viewBox="-60 -90 120 94"><Auto /></svg>
      </div>
    </div>
  );
}

/** Pieces around the page and the pause button. Lies over the page without catching clicks. */
export function FestivalLayer({ festival, preview = false, button = true }: { festival: Current; preview?: boolean; button?: boolean }) {
  return <><Particles festival={festival} area="page" preview={preview} />{button && <PauseButton />}</>;
}

/** Everything outside the banner, for whichever shop page is open. */
export function FestivalPage() {
  // The sign-in page has its own street and pause button.
  const { festival } = useFestival(), own = useLocation().pathname === "/login";
  return festival && <>{festival.street && !own && <FestivalStreet festival={festival} />}<FestivalLayer festival={festival} button={!own} /></>;
}
