import type { Kind } from "../../lib/offerText";
import "./offers.css";

/** One small moving picture for each kind of offer. */
export function OfferArt({ kind }: { kind: Kind }) {
  return (
    <svg className={"offer-art art-" + kind} viewBox="0 0 96 72" aria-hidden="true">
      {kind === "percent" && <g className="swing"><path d="M48 6 78 24v34a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6V24z" fill="#16a34a" /><circle cx="48" cy="19" r="4.5" fill="#fff" /><circle cx="37" cy="37" r="6" fill="none" stroke="#fff" strokeWidth="4.5" /><circle cx="59" cy="53" r="6" fill="none" stroke="#fff" strokeWidth="4.5" /><path d="M61 32 35 58" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" /></g>}
      {kind === "fixed" && <><rect x="10" y="20" width="76" height="42" rx="6" fill="#86d3a0" /><g className="lift"><rect x="10" y="14" width="76" height="42" rx="6" fill="#15803d" /><circle cx="48" cy="35" r="14" fill="#dcfce7" /><path d="M42 28h12M42 33h12M43 28c9 0 9 9 0 9l8 8" fill="none" stroke="#14532d" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></g></>}
      {kind === "buy_get" && <><path d="M8 28h26v36H8zM11 28l3-9h14l3 9" fill="#16a34a" /><path d="M37 28h26v36H37zM40 28l3-9h14l3 9" fill="#15803d" /><rect x="13" y="38" width="16" height="12" rx="2" fill="#dcfce7" /><rect x="42" y="38" width="16" height="12" rx="2" fill="#dcfce7" /><g className="pop"><path d="M66 36h26v28H66z" fill="#f59e0b" /><path d="M64 28h30v10H64z" fill="#fbbf24" /><path d="M79 28v36" stroke="#b45309" strokeWidth="5" /><path d="M79 28c-13-3-11-15-3-11 3 2 3 7 3 11 0-4 0-9 3-11 8-4 10 8-3 11z" fill="#b45309" /></g></>}
      {kind === "combo" && <><path d="M14 38h68l-7 28H21z" fill="#c07a2c" /><path d="M14 38h68l-2 8H16z" fill="#a3611c" /><path d="M20 38C20 2 76 2 76 38" fill="none" stroke="#a3611c" strokeWidth="4" /><g className="drop"><path d="M26 38V22l3-6h10l3 6v16z" fill="#16a34a" /></g><g className="drop late"><rect x="50" y="15" width="7" height="6" rx="1" fill="#b45309" /><path d="M46 38V27q0-6 7.5-6t7.5 6v11z" fill="#fbbf24" /></g></>}
      {kind === "tiers" && <><path d="M8 64V50h20v14z" fill="#86d3a0" /><path d="M34 64V36h20v28z" fill="#34b765" /><path d="M60 64V20h22v44z" fill="#15803d" /><g className="climb"><circle cx="18" cy="41" r="8" fill="#fbbf24" stroke="#b45309" strokeWidth="2.5" /><path d="M15 38h6M15 41h6M16 38c4 0 4 4 0 4l4 4" fill="none" stroke="#7c3f00" strokeWidth="1.5" strokeLinecap="round" /></g></>}
    </svg>
  );
}

/** A paper ticket: the saving on the stub, the details beside it. */
export function Ticket({ kind, big, name, quiet = false, children }: { kind: Kind; big: string; name: string; quiet?: boolean; children?: React.ReactNode }) {
  return (
    <div className={"offer-ticket kind-" + kind + (quiet ? " quiet" : "")}>
      <div className="offer-stub"><OfferArt kind={kind} /></div>
      <div className="offer-body"><strong className="offer-big">{big}</strong>{name !== big && <span className="offer-name">{name}</span>}{children}</div>
    </div>
  );
}
