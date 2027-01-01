/** A small drawing for a vehicle type, chosen from its name. Decoration only. */
export function VehicleArt({ name }: { name: string }) {
  const text = name.toLowerCase(), kind = /2|two|bike|scooter|cycle/.test(text) ? 2 : /3|three|auto/.test(text) ? 3 : /truck|lorry|tempo|6|eicher/.test(text) ? 6 : 4;
  const wheel = (x: number) => <g key={x} className="vehicle-wheel"><circle cx={x} cy="58" r="9" fill="#1f2937" /><path d={`M${x - 5} 58H${x + 5}M${x} 53V63`} stroke="#cbd5e1" strokeWidth="2" /></g>;
  return (
    <svg className="vehicle-art" viewBox="0 0 120 72" aria-hidden="true">
      <path d="M4 67H116" stroke="#86c79b" strokeWidth="3" strokeLinecap="round" strokeDasharray="14 9" />
      {kind === 2 && <><path d="M32 58L44 40H70L84 58M70 40L66 24H76" fill="none" stroke="#15803d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><path d="M24 14H48V36H24Z" fill="#f59e0b" /><path d="M32 14H40V36H32Z" fill="#fff" opacity=".5" /><path d="M40 38H62" stroke="#14532d" strokeWidth="6" strokeLinecap="round" />{wheel(30)}{wheel(86)}</>}
      {kind === 3 && <><path d="M18 28H68V56H18Z" fill="#facc15" /><path d="M68 18H84Q98 24 100 56H68Z" fill="#15803d" /><path d="M74 25H83Q90 30 92 40H74Z" fill="#dff3fb" /><path d="M26 20H42V28H26ZM44 15H60V28H44Z" fill="#d99a4e" />{wheel(34)}{wheel(88)}</>}
      {kind === 4 && <><path d="M12 22H74V56H12Z" fill="#16a34a" /><path d="M74 28H92L106 42V56H74Z" fill="#15803d" /><path d="M80 33H90L99 43H80Z" fill="#dff3fb" /><path d="M43 30q-12 8 0 19q12 -11 0 -19z" fill="#dcfce7" />{wheel(32)}{wheel(90)}</>}
      {kind === 6 && <><path d="M8 10H78V54H8Z" fill="#fff" stroke="#15803d" strokeWidth="4" /><path d="M8 42H78V54H8Z" fill="#16a34a" /><path d="M82 24H100L112 40V56H82Z" fill="#15803d" /><path d="M88 29H98L106 40H88Z" fill="#dff3fb" />{wheel(24)}{wheel(46)}{wheel(97)}</>}
    </svg>
  );
}
