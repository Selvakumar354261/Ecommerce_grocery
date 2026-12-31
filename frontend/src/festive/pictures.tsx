import type { Placed } from "../lib/festivals";
import { drawings } from "./art";

/* Every picture stands on the point 0,0 and grows upwards, so a scene only says where its feet are. */
const GOLD = "#fbbf24", WARM = "#ffd76a";

function Windows({ x, y, w = 30, h = 28 }: { x: number; y: number; w?: number; h?: number }) {
  return <g><rect x={x - 10} y={y - 8} width={w + 20} height={h + 16} rx="12" fill={WARM} opacity=".22" /><rect x={x} y={y} width={w} height={h} fill={WARM} /><path d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} stroke="#7c4a12" strokeWidth="3" /></g>;
}

function Tree() {
  const tiers = [[-92, -26, 74], [-140, -74, 58], [-186, -122, 42]];
  return (
    <>
      <rect x="-10" y="-28" width="20" height="28" fill="#6b3f1d" />
      {tiers.map(([top, bottom, half], i) => (
        <g key={i}>
          <path d={`M0 ${top - 22}L${half} ${bottom}Q${half / 2} ${bottom + 12} 0 ${bottom + 4}Q${-half / 2} ${bottom + 12} ${-half} ${bottom}Z`} fill={["#11603a", "#157347", "#1b8553"][i]} />
          <path d={`M${half} ${bottom}Q${half / 2} ${bottom + 12} 0 ${bottom + 4}Q${-half / 2} ${bottom + 12} ${-half} ${bottom}L${-half * 0.82} ${bottom - 12}Q${-half / 2} ${bottom - 2} 0 ${bottom - 8}Q${half / 2} ${bottom - 2} ${half * 0.82} ${bottom - 12}Z`} fill="#fff" opacity=".9" />
        </g>
      ))}
      <g className="fx-glow">{[[-36, -46, "#fbbf24"], [22, -54, "#f87171"], [46, -40, "#60a5fa"], [-22, -96, "#60a5fa"], [24, -104, "#fbbf24"], [-4, -72, "#f472b6"], [4, -146, "#f87171"]].map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="5.5" fill={c as string} />)}</g>
      <circle cy="-210" r="22" fill={GOLD} opacity=".22" className="fx-glow" />
      <path d="M0 -228L5 -215L19 -214L8 -205L12 -192L0 -199L-12 -192L-8 -205L-19 -214L-5 -215Z" fill="#fde047" />
    </>
  );
}

function Cabin() {
  return (
    <>
      <path d="M36 -128h22v44H36z" fill="#8f3216" /><path d="M32 -134h30v9H32z" fill="#fff" />
      <g className="fx-bob"><circle cx="48" cy="-152" r="8" fill="#fff" opacity=".45" /><circle cx="54" cy="-174" r="11" fill="#fff" opacity=".28" /></g>
      <path d="M-78 0V-66H78V0Z" fill="#86351a" /><path d="M-78 -14H78M-78 -30H78M-78 -46H78" stroke="#6d2811" strokeWidth="2" />
      <path d="M-98 -58L0 -132L98 -58Q60 -50 0 -58Q-60 -50 -98 -58Z" fill="#fff" /><path d="M-98 -58Q-60 -50 0 -58Q60 -50 98 -58L92 -63Q50 -57 0 -65Q-50 -57 -92 -63Z" fill="#cfe0f2" />
      <rect x="-14" y="-44" width="28" height="44" fill="#4a1c0c" /><circle cx="8" cy="-22" r="2" fill={GOLD} /><Windows x={-64} y={-44} /><Windows x={34} y={-44} />
    </>
  );
}

function Hut() {
  return (
    <>
      <path d="M-62 0V-56H62V0Z" fill="#e3a463" /><path d="M-62 0V-12H62V0Z" fill="#b5532a" />
      <path d="M-92 -48L-30 -112H30L92 -48Q0 -36 -92 -48Z" fill="#c58a2b" /><path d="M-70 -56L-26 -106M-44 -52L-12 -108M-16 -50L-2 -110M16 -50L8 -110M44 -52L20 -108M70 -56L30 -104" stroke="#97651a" strokeWidth="3" />
      <rect x="-15" y="-42" width="30" height="42" fill="#5a2c12" /><path d="M-22 -46Q0 -32 22 -46" fill="none" stroke="#f97316" strokeWidth="5" strokeDasharray="5 3" />
      <Windows x={-50} y={-38} w={20} h={18} /><Windows x={30} y={-38} w={20} h={18} />
      <path d="M-15 -10H15" stroke="#fff" strokeWidth="2" strokeDasharray="3 3" />
    </>
  );
}

function Home() {
  return (
    <>
      <path d="M-84 0V-100H84V0Z" fill="#f2d3a2" /><path d="M-92 -100H92V-112H-92Z" fill="#b45309" /><path d="M-84 -112V-128H84V-112M-60 -128V-112M-30 -128V-112M0 -128V-112M30 -128V-112M60 -128V-112" fill="none" stroke="#b45309" strokeWidth="4" />
      <Windows x={-66} y={-84} w={28} h={24} /><Windows x={38} y={-84} w={28} h={24} /><path d="M-92 -50H92V-44H-92Z" fill="#b45309" />
      <rect x="-18" y="-40" width="36" height="40" fill="#6b2f10" /><path d="M-70 0V-44M70 0V-44M-44 0V-44M44 0V-44" stroke="#d99a4e" strokeWidth="7" />
      <g className="fx-glow">{[-84, -56, -28, 0, 28, 56, 84].map((x) => <circle key={x} cx={x} cy="-133" r="4.5" fill="#fde047" />)}</g>
      <path d="M-24 -42Q0 -28 24 -42" fill="none" stroke="#f97316" strokeWidth="5" strokeDasharray="5 3" />
    </>
  );
}

function Palm() {
  const leaf = "M0 0Q34 -30 78 4Q42 -8 0 0Z";
  return (
    <>
      <path d="M-7 0Q-10 -70 8 -146L17 -144Q4 -70 9 0Z" fill="#8a5a2b" /><path d="M-7 -20H8M-7 -44H6M-5 -68H7M-2 -92H9M3 -116H13" stroke="#6e431c" strokeWidth="2.5" />
      <g transform="translate(12 -146)"><g className="fx-swing">{[-168, -135, -90, -45, -10, 22, 158].map((r, i) => <path key={r} d={leaf} fill={i % 2 ? "#1f8a43" : "#2ea457"} transform={`rotate(${r})${Math.abs(r) > 90 ? " scale(1 -1)" : ""}`} />)}</g><circle cx="-7" cy="7" r="7" fill="#7a4a1c" /><circle cx="7" cy="9" r="7" fill="#8f5a24" /></g>
    </>
  );
}

function Cane() {
  return (
    <>
      {[-14, 0, 14].map((x, i) => (
        <g key={x} transform={`rotate(${(i - 1) * 7})`}>
          <path d={`M${x} 0V-128`} stroke={["#5b8f33", "#7a4b72", "#5b8f33"][i]} strokeWidth="9" strokeLinecap="round" /><path d={`M${x - 5} -22h10M${x - 5} -46h10M${x - 5} -70h10M${x - 5} -94h10M${x - 5} -116h10`} stroke="#e7efc0" strokeWidth="2.5" />
          <path d={`M${x} -124Q${x - 34} -160 ${x - 48} -118Q${x - 28} -138 ${x} -124Q${x + 34} -166 ${x + 48} -120Q${x + 28} -140 ${x} -124Q${x + 4} -160 ${x - 8} -178Q${x - 14} -150 ${x} -124Z`} fill="#3f9b3f" />
        </g>
      ))}
      <path d="M-24 -56Q0 -48 24 -56" fill="none" stroke="#f97316" strokeWidth="6" />
    </>
  );
}

function Banana() {
  const leaf = "M0 0Q18 -40 14 -84Q-16 -54 0 0Z";
  return (
    <>
      <path d="M-9 0Q-4 -50 -6 -92H8Q6 -50 11 0Z" fill="#9bbf5a" /><path d="M0 0Q3 -50 1 -92" stroke="#7da142" strokeWidth="3" fill="none" />
      <g transform="translate(1 -88)"><g className="fx-swing">{[-104, -62, -24, 14, 52, 94].map((r, i) => <g key={r} transform={`rotate(${r})`}><path d={leaf} fill={i % 2 ? "#2f9e44" : "#49b85a"} /><path d="M0 0Q8 -40 13 -80" stroke="#c9ecb0" strokeWidth="2" fill="none" /></g>)}</g></g>
      <path d="M8 -80Q30 -78 28 -50" fill="none" stroke="#7da142" strokeWidth="4" />{[0, 1, 2].map((i) => <path key={i} d={`M18 ${-66 + i * 10}Q28 ${-56 + i * 10} 40 ${-66 + i * 10}`} fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />)}
    </>
  );
}

function Gopuram() {
  const tiers = [[62, 40], [53, 32], [45, 28], [37, 24], [29, 20]];
  let y = 0;
  return (
    <>
      {tiers.map(([half, height], i) => {
        const base = y; y -= height;
        return (
          <g key={i}>
            <path d={`M${-half} ${base}L${-half + 6} ${base - height}H${half - 6}L${half} ${base}Z`} fill={["#d9853b", "#e9a24b", "#d9853b", "#e9a24b", "#d9853b"][i]} /><path d={`M${-half - 3} ${base - height}h${half * 2 + 6}v5h${-(half * 2 + 6)}z`} fill="#fde2a5" />
            {i > 0 && Array.from({ length: 7 - i }, (_, n) => <path key={n} d={`M${(n - (6 - i) / 2) * 13 - 3.5} ${base - 4}v-9a3.5 3.5 0 0 1 7 0v9z`} fill={n % 2 ? "#7c2d12" : "#0f766e"} />)}
          </g>
        );
      })}
      <path d="M-16 0V-22A16 16 0 0 1 16 -22V0Z" fill="#4a1c0c" /><path d="M-9 0V-20A9 9 0 0 1 9 -20V0Z" fill={WARM} className="fx-glow" />
      <path d={`M-26 ${y}Q-26 ${y - 20} 0 ${y - 20}Q26 ${y - 20} 26 ${y}Z`} fill="#c2571a" />{[-16, 0, 16].map((x) => <path key={x} d={`M${x} ${y - 34}q5 6 3 10q3 5 -3 6q-6 -1 -3 -6q-2 -4 3 -10z`} fill={GOLD} />)}
    </>
  );
}

function Mosque() {
  return (
    <>
      {[-92, 92].map((x) => <g key={x}><path d={`M${x - 9} 0V-132H${x + 9}V0Z`} fill="#e9dcc0" /><path d={`M${x - 14} -96h28v7h-28zM${x - 14} -132h28v7h-28z`} fill="#c9a659" /><path d={`M${x - 11} -132Q${x - 13} -150 ${x} -162Q${x + 13} -150 ${x + 11} -132Z`} fill="#17877b" /><path d={`M${x} -162v-10`} stroke={GOLD} strokeWidth="3" /></g>)}
      <path d="M-74 0V-62H74V0Z" fill="#f4ead2" /><path d="M-78 -62H78V-70H-78Z" fill="#c9a659" />
      {[-52, 52].map((x) => <path key={x} d={`M${x - 18} -70Q${x - 22} -90 ${x} -102Q${x + 22} -90 ${x + 18} -70Z`} fill="#17877b" />)}
      <path d="M-34 -70Q-46 -104 0 -132Q46 -104 34 -70Z" fill="#1d9d8e" /><path d="M0 -132V-142" stroke={GOLD} strokeWidth="3" /><path d="M6 -160A9 9 0 1 0 6 -144A7 7 0 1 1 6 -160Z" fill={GOLD} />
      <path d="M-17 0V-28Q-17 -44 0 -52Q17 -44 17 -28V0Z" fill={WARM} className="fx-glow" /><path d="M-60 -12V-30Q-60 -40 -51 -45Q-42 -40 -42 -30V-12ZM42 -12V-30Q42 -40 51 -45Q60 -40 60 -30V-12Z" fill={WARM} />
    </>
  );
}

function Pookalam() {
  const rings = [["#c2410c", 100], ["#fde047", 84], ["#be185d", 67], ["#fff7e6", 51], ["#f97316", 36], ["#facc15", 20]] as const;
  return <g transform="translate(0 -8) scale(1 .22)">{rings.map(([color, r], i) => <g key={r}>{Array.from({ length: 16 }, (_, n) => <circle key={n} r={r * 0.2} cx={Math.cos((n + i / 2) * Math.PI / 8) * r * 0.88} cy={Math.sin((n + i / 2) * Math.PI / 8) * r * 0.88} fill={color} />)}<circle r={r * 0.9} fill={color} /></g>)}</g>;
}

function Boat() {
  return (
    <>
      <ellipse cy="4" rx="190" ry="18" fill="#3b82a0" /><path d="M-160 8h60M-30 12h80M90 6h60" stroke="#9fd3e6" strokeWidth="3" />
      <g className="fx-bob">
        {Array.from({ length: 7 }, (_, i) => -84 + i * 28).map((x) => <g key={x}><path d={`M${x + 4} -26L${x + 24} 8`} stroke="#d9a75f" strokeWidth="4" /><path d={`M${x - 8} -14v-14q8 -8 16 0v14z`} fill="#fff" /><circle cx={x} cy="-39" r="7" fill="#8a4f2a" /><path d={`M${x - 7} -41q7 -10 14 0z`} fill="#dc2626" /></g>)}
        <path d="M-150 -20Q-90 -14 60 -14Q130 -16 168 -78Q176 -84 178 -72Q160 0 100 6H-110Q-140 4 -150 -20Z" fill="#5a2c12" /><path d="M-134 -8Q0 -2 128 -12" stroke={GOLD} strokeWidth="4" fill="none" strokeDasharray="10 5" /><circle cx="170" cy="-76" r="8" fill={GOLD} />
      </g>
    </>
  );
}

function Umbrella() {
  return (
    <>
      <path d="M0 0V-132" stroke="#a16207" strokeWidth="6" /><path d="M0 -138v-14" stroke={GOLD} strokeWidth="5" /><circle cy="-154" r="5" fill={GOLD} />
      <path d="M-68 -92Q-60 -140 0 -142Q60 -140 68 -92Q34 -100 0 -92Q-34 -100 -68 -92Z" fill="#dc2626" /><path d="M-24 -95Q-20 -138 0 -142Q20 -138 24 -95Q12 -97 0 -92Q-12 -97 -24 -95Z" fill={GOLD} />
      <g className="fx-swing">{[-64, -44, -22, 0, 22, 44, 64].map((x) => <g key={x}><path d={`M${x} -94v14`} stroke="#fff7e6" strokeWidth="2" /><circle cx={x} cy="-77" r="4.500" fill="#fde047" /></g>)}</g>
      <path d="M-26 0L-14 -14H14L26 0Z" fill="#7c2d12" />
    </>
  );
}

function Flag() {
  return (
    <>
      <path d="M-26 0V-10H26V0ZM-16 -10V-20H16V-10Z" fill="#d6d3d1" /><path d="M0 -20V-206" stroke="#e7e5e4" strokeWidth="6" /><circle cy="-209" r="6" fill={GOLD} />
      <g className="fx-wave"><path d="M3 -202Q35 -214 62 -202T118 -202V-178Q90 -168 62 -178T3 -178Z" fill="#ff9933" /><path d="M3 -178Q35 -190 62 -178T118 -178V-154Q90 -144 62 -154T3 -154Z" fill="#fff" /><path d="M3 -154Q35 -166 62 -154T118 -154V-130Q90 -120 62 -130T3 -130Z" fill="#138808" />
        <g stroke="#1a3a8f" fill="none"><circle cx="60" cy="-166" r="10" strokeWidth="2" />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M50 -166h20" strokeWidth=".7" transform={`rotate(${i * 15} 60 -166)`} />)}</g></g>
    </>
  );
}

function Gate() {
  return (
    <>
      <path d="M-66 0V-112H-24V-62A24 24 0 0 1 24 -62V-112H66V0H24V-62A24 24 0 0 0 -24 -62V0Z" fill="#d8b27c" /><path d="M-24 -62A24 24 0 0 1 24 -62V-112H-24Z" fill="#e6c594" /><path d="M-74 -112H74V-124H-74ZM-60 -124H60V-136H-60ZM-30 -136H30V-144H-30Z" fill="#c79a5f" />
      <path d="M-60 -96H-32M60 -96H32M-60 -20H-32M60 -20H32" stroke="#b18145" strokeWidth="3" /><path d="M-54 0V-32A8 8 0 0 1 -38 -32V0M38 0V-32A8 8 0 0 1 54 -32V0" fill="#a87940" /><path d="M-24 -62A24 24 0 0 1 24 -62" fill="none" stroke="#b18145" strokeWidth="4" />
      <path d="M-80 0V-6H80V0Z" fill="#b18145" />
    </>
  );
}

function Skyline() {
  const heights = [70, 120, 92, 150, 84, 132, 104, 60, 74, 88, 96, 66, 110, 142, 90, 160, 100, 126, 78];
  return <>{heights.map((h, i) => { const x = -722 + i * 76; return <g key={i}><path d={`M${x} 0V${-h}H${x + 72}V0Z`} fill={i % 2 ? "#1b2a63" : "#223476"} />{Array.from({ length: Math.floor((h - 14) / 17) * 4 }, (_, n) => (n * 7 + i * 5) % 3 !== 0 && <rect key={n} x={x + 9 + (n % 4) * 15} y={-h + 10 + Math.floor(n / 4) * 17} width="8" height="9" fill={(n + i) % 4 ? "#fcd34d" : "#93c5fd"} opacity=".8" />)}</g>; })}</>;
}

function Books() {
  return <><path d="M-46 0V-16H44V0Z" fill="#1d4ed8" /><path d="M-40 -16V-31H46V-16Z" fill="#15803d" /><path d="M-44 -31V-46H38V-31Z" fill="#c2410c" /><path d="M40 -13v10M42 -28v9M34 -43v9" stroke="#fff7e6" strokeWidth="5" /><g fill="#f97316">{[-30, -18, -6, 6, 18].map((x) => <circle key={x} cx={x} cy="-50" r="6.500" />)}</g><circle cx="-12" cy="-57" r="6" fill="#fde047" /><path d="M-50 -2L-30 -52" stroke={GOLD} strokeWidth="0" /></>;
}
function Tools() {
  return <><path d="M-44 0V-34H44V0Z" fill="#b91c1c" /><path d="M-44 -34H44V-42H-44Z" fill="#7f1d1d" /><path d="M-18 -42V-54H18V-42" fill="none" stroke="#d6d3d1" strokeWidth="6" /><path d="M-8 -26H8V-14H-8Z" fill={GOLD} /><path d="M30 -42L48 -84L58 -80L40 -40Z" fill="#a16207" /><path d="M36 -92L70 -78L66 -68L32 -82Z" fill="#94a3b8" /><path d="M-32 -42L-46 -82" stroke="#cbd5e1" strokeWidth="8" /><path d="M-56 -84a11 11 0 1 1 18 -4l-8 -2l-4 6z" fill="#cbd5e1" /></>;
}

export function ShopFront({ name, color = "#15803d", width = 150 }: { name: string; color?: string; width?: number }) {
  const w = width / 2, stripe = width / 10;
  return (
    <>
      <path d={`M${-w} 0V-106H${w}V0Z`} fill="#fff4dc" /><path d={`M${-w - 5} -134H${w + 5}V-98H${-w - 5}Z`} fill={color} /><path d={`M${-w - 5} -134H${w + 5}V-129H${-w - 5}Z`} fill="#fff" opacity=".35" />
      <text y="-109" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" textLength={name.length * 10.5 > width - 16 ? width - 16 : undefined} lengthAdjust="spacingAndGlyphs">{name}</text>
      {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${-w + i * stripe} -98h${stripe}v22a${stripe / 2} 7 0 0 1 ${-stripe} 0z`} fill={i % 2 ? "#fff" : color} />)}
      <rect x={-w + 10} y="-64" width={width * 0.52} height="44" fill="#ffe9a8" /><path d={`M${-w + 10} -42h${width * 0.52}`} stroke="#b7791f" strokeWidth="3" />
      {[0, 1].map((r) => Array.from({ length: 6 }, (_, i) => <circle key={`${r}${i}`} cx={-w + 18 + i * (width * 0.52 - 16) / 5} cy={-48 + r * 21} r="5" fill={["#f97316", "#65a30d", "#dc2626", "#eab308"][(i + r) % 4]} />))}
      <path d={`M${-w + 6} -20h${width * 0.52 + 8}v20h${-(width * 0.52 + 8)}z`} fill={color} opacity=".85" /><rect x={w - 44} y="-68" width="32" height="68" fill="#7a4a21" /><rect x={w - 39} y="-62" width="22" height="28" fill="#ffe9a8" /><circle cx={w - 17} cy="-28" r="2.500" fill={GOLD} />
    </>
  );
}

const Wheel = ({ x, r }: { x: number; r: number }) => <g transform={`translate(${x} ${-r})`}><circle r={r} fill="#1c1917" /><g className="fx-wheel"><circle r={r * 0.55} fill="#d6d3d1" /><path d={`M${-r * 0.5} 0H${r * 0.5}M0 ${-r * 0.5}V${r * 0.5}`} stroke="#57534e" strokeWidth={r * 0.18} /></g></g>;

/** Vehicles face right. */
export function Truck({ load }: { load?: string }) {
  return (
    <>
      <g className="fx-ride">
        {load && <><g transform="translate(-58 -44) scale(.42)"><Picture name={load} /></g><g transform="translate(-12 -44) scale(.36)"><Picture name="gift" /></g></>}
        {!load && [-84, -56, -28].map((x, i) => <path key={x} d={`M${x} -44q-4 -20 4 -36q9 3 18 0q8 16 4 36z`} fill={["#fff7e6", "#f1e2c4", "#fff7e6"][i]} stroke="#b7791f" />)}
        <path d="M-104 -46H22V-16H-104Z" fill="#15803d" /><path d="M-104 -46H22V-41H-104Z" fill="#fde047" /><text x="-17" y="-24" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff">CHINNU</text>
        <path d="M24 -16V-90H60Q76 -90 80 -70L85 -46Q96 -44 96 -32V-16Z" fill="#dc2626" /><path d="M42 -80H60Q68 -80 71 -68L75 -50H42Z" fill="#dff3ff" /><circle cx="56" cy="-60" r="9" fill="#8a4f2a" /><path d="M46 -63q10 -16 20 0z" fill="#1c1917" /><path d="M44 -50q12 -8 24 0z" fill="#fde047" />
        <path d="M28 -44H38" stroke="#fff" strokeWidth="3" /><circle cx="93" cy="-32" r="5" fill="#fff3b0" /><path d="M96 -36L140 -46V-16L96 -28Z" fill="#fff3b0" opacity=".25" /><path d="M24 -92Q50 -80 78 -78" fill="none" stroke="#f97316" strokeWidth="5" strokeDasharray="5 3" />
      </g>
      <Wheel x={-72} r={17} /><Wheel x={60} r={17} />
    </>
  );
}
export function Scooter({ santa = false }: { santa?: boolean }) {
  return (
    <>
      <g className="fx-ride">
        <path d="M-46 -34V-116" stroke="#78716c" strokeWidth="3" /><g className="fx-wave"><path d="M-46 -116H-112V-84H-46Z" fill="#15803d" /><text x="-79" y="-95" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">CHINNU</text></g>
        <path d="M-52 -24Q-50 -44 -22 -44H8L22 -20Q34 -18 38 -52L30 -72" fill="none" stroke="#b91c1c" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" /><path d="M-54 -20Q-54 -46 -20 -46H2Q8 -30 -6 -20Z" fill="#dc2626" /><path d="M-40 -50H0" stroke="#292524" strokeWidth="8" strokeLinecap="round" /><path d="M20 -76H38" stroke="#292524" strokeWidth="5" strokeLinecap="round" /><circle cx="38" cy="-62" r="5" fill="#fff3b0" />
        <path d="M-14 -52L12 -46L14 -22" fill="none" stroke="#1e3a8a" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" /><path d="M-28 -52Q-28 -92 -10 -92Q6 -90 2 -52Z" fill="#f59e0b" /><path d="M-8 -84L8 -68L28 -76" fill="none" stroke="#8a4f2a" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="-6" cy="-106" r="13" fill="#8a4f2a" />{santa ? <><path d="M-20 -110Q-16 -134 6 -126L-24 -120L8 -110Z" fill="#dc2626" /><path d="M-20 -110H9" stroke="#fff" strokeWidth="7" strokeLinecap="round" /><circle cx="-25" cy="-120" r="5" fill="#fff" /></> : <><path d="M-20 -106Q-20 -122 -5 -122Q10 -121 9 -108Z" fill="#15803d" /><path d="M9 -108L-2 -108" stroke="#0f172a" strokeWidth="4" /></>}<circle cx="2" cy="-103" r="1.600" fill="#1c1917" />
      </g>
      <Wheel x={-38} r={14} /><Wheel x={34} r={14} />
    </>
  );
}
export function Auto() {
  return (
    <>
      <g className="fx-ride"><path d="M-50 -14V-58H-6V-34H20L30 -60H36Q52 -40 52 -14Z" fill="#facc15" /><path d="M-54 -56Q-50 -84 -30 -84H20Q32 -82 38 -58H30L24 -70H-4V-56Z" fill="#1c1917" /><path d="M-40 -70H-14V-56H-40Z" fill="#dff3ff" /><path d="M26 -70L36 -52" stroke="#dff3ff" strokeWidth="4" /><path d="M-50 -26H52" stroke="#15803d" strokeWidth="6" /><circle cx="8" cy="-56" r="8" fill="#8a4f2a" /><path d="M-2 -34q10 -18 20 0z" fill="#a8703a" /><circle cx="50" cy="-28" r="4" fill="#fff3b0" /></g>
      <Wheel x={-34} r={12} /><Wheel x={36} r={12} />
    </>
  );
}

const own: Record<string, () => React.ReactNode> = { tree: Tree, cabin: Cabin, hut: Hut, home: Home, palm: Palm, cane: Cane, banana: Banana, gopuram: Gopuram, mosque: Mosque, pookalam: Pookalam, boat: Boat, umbrella: Umbrella, flag: Flag, gate: Gate, skyline: Skyline, books: Books, tools: Tools, truck: () => <Truck />, scooter: () => <Scooter /> };

/** A named picture; names from the festival cards are reused at the same size. */
export function Picture({ name }: { name: string }) {
  if (name.startsWith("shop:")) return <ShopFront name={name.slice(5)} />;
  const Own = own[name];
  if (Own) return <Own />;
  const Drawn = drawings[name];
  return Drawn ? <g transform="translate(-60 -110)"><Drawn /></g> : null;
}
export const Pictures = ({ list }: { list: Placed[] }) => <>{list.map(([name, x, y, size], i) => <g key={i} transform={`translate(${x} ${y}) scale(${size})`}><Picture name={name} /></g>)}</>;

export function Flyer({ kind }: { kind: "sleigh" | "birds" | "balloons" }) {
  if (kind === "birds") return <svg viewBox="0 0 150 60" className="fx-flyer" aria-hidden="true"><g fill="none" stroke="#1c1917" strokeWidth="3" strokeLinecap="round" opacity=".75">{[[20, 34, 1], [58, 18, 0.8], [66, 44, 0.7], [104, 28, 0.9]].map(([x, y, s]) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><path className="fx-flap" d="M-14 -5Q-6 -9 0 0Q6 -9 14 -5" /></g>)}</g></svg>;
  if (kind === "balloons") return <svg viewBox="0 0 150 90" className="fx-flyer" aria-hidden="true">{[["#f472b6", 50], ["#fde047", 78], ["#60a5fa", 104]].map(([c, x], i) => <g key={c} transform={`translate(${x} ${i % 2 ? 26 : 36})`}><path d="M0 20Q-5 34 3 48" stroke="#fff" fill="none" opacity=".7" /><ellipse rx="15" ry="20" fill={c as string} /><path d="M-7 -8q2 -7 6 -8" stroke="#fff" strokeWidth="3" fill="none" opacity=".7" strokeLinecap="round" /></g>)}</svg>;
  return (
    <svg viewBox="0 0 250 76" className="fx-flyer wide" aria-hidden="true">
      <path d="M8 64Q40 72 78 64Q86 60 84 52M22 50V64M62 50V64" fill="none" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" /><path d="M6 22Q14 24 16 36H56Q66 34 70 22Q80 26 76 40Q72 54 56 54H22Q8 50 6 22Z" fill="#dc2626" /><path d="M18 36Q16 16 28 14Q36 24 34 36Z" fill="#7c4a12" /><path d="M36 38Q34 18 46 18Q58 20 58 38Z" fill="#ef4444" /><circle cx="47" cy="13" r="8" fill="#f2c9a1" /><path d="M39 15Q46 30 55 15Q54 26 47 26Q40 26 39 15Z" fill="#fff" /><path d="M39 9Q42 -4 56 4L52 9Z" fill="#dc2626" /><path d="M38 9H56" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><circle cx="58" cy="5" r="3" fill="#fff" />
      <path d="M72 34Q150 44 232 30" fill="none" stroke="#fbbf24" strokeWidth="1.500" />
      {[100, 144, 188].map((x, i) => <g key={x} transform={`translate(${x} ${i % 2 ? 30 : 34})`}><g className="fx-ride"><path d="M0 0Q16 -8 32 0L40 -16L50 -14L48 -7L40 -4Q38 10 28 11H8Q-2 10 0 0Z" fill="#a8703a" /><path d="M8 9L0 24M12 10L16 24M26 10L22 24M31 8L42 20" stroke="#8a5a2b" strokeWidth="3.500" strokeLinecap="round" /><path d="M41 -15L36 -28M38 -23L31 -26M44 -15L46 -28M45 -22L52 -26" stroke="#e7c9a0" strokeWidth="2" strokeLinecap="round" /><circle cx="50" cy="-11" r="2.500" fill={i === 2 ? "#ef4444" : "#1c1917"} /></g></g>)}
    </svg>
  );
}
