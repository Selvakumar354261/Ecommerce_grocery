/** Bars that grow, a line that draws itself, and a bill coming out of the printer. Decoration only. */
export function ReportScene() {
  const bars = [46, 70, 58, 92, 78, 118, 134];
  return (
    <svg className="report-scene" viewBox="0 0 460 200" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <g className="scene-coins">
        {[[36, 62, 15], [70, 30, 11], [428, 40, 13]].map(([x, y, r]) => <g key={x} transform={`translate(${x} ${y})`}><g className="scene-coin"><circle r={r} fill="#f5b82e" stroke="#fcd34d" strokeWidth="2.5" /><text y={r * 0.38} textAnchor="middle" fontSize={r * 1.1} fontWeight="700" fill="#7c4a03">₹</text></g></g>)}
      </g>
      <path d="M96 184H352" stroke="#ffffff66" strokeWidth="3" strokeLinecap="round" />
      {bars.map((h, i) => <rect key={i} className="scene-bar" style={{ animationDelay: `${0.15 + i * 0.09}s` }} x={104 + i * 35} y={182 - h} width="23" height={h} rx="6" fill={i === 6 ? "#fde047" : i % 2 ? "#86efac" : "#bbf7d0"} />)}
      <path className="scene-line" pathLength="1" d="M115 122 150 100 185 110 220 74 255 88 290 48 325 30" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="scene-dot" cx="325" cy="30" r="7" fill="#fff" />
      <g transform="translate(364 0)">
        <clipPath id="report-paper"><rect x="0" y="0" width="84" height="140" /></clipPath>
        <g clipPath="url(#report-paper)"><g className="scene-bill"><path d="M12 38h60v104H12z" fill="#fff" /><path d="M12 38l6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6z" fill="#fff" />
          {[54, 66, 78, 90].map((y) => <g key={y}><path d={`M20 ${y}h24`} stroke="#9db5a5" strokeWidth="4" strokeLinecap="round" /><path d={`M54 ${y}h10`} stroke="#5f7a69" strokeWidth="4" strokeLinecap="round" /></g>)}
          <path d="M20 108h44" stroke="#15803d" strokeWidth="6" strokeLinecap="round" /></g></g>
        <rect x="0" y="134" width="84" height="50" rx="10" fill="#0f3d24" /><rect x="8" y="137" width="68" height="6" rx="3" fill="#052e16" /><circle className="scene-lamp" cx="68" cy="164" r="5" fill="#4ade80" /><rect x="14" y="156" width="34" height="16" rx="4" fill="#14532d" />
      </g>
    </svg>
  );
}
