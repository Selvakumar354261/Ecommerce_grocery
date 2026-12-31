import { createContext, useContext, useEffect, useState } from "react";
import { Alert, Button, Paper } from "@mui/material";
import AutoFixHigh from "@mui/icons-material/AutoFixHigh";
import HelpOutlined from "@mui/icons-material/HelpOutlined";
import RemoveShoppingCartOutlined from "@mui/icons-material/RemoveShoppingCartOutlined";
import TrendingDown from "@mui/icons-material/TrendingDown";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, money, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import { probe, saferDraft, withoutLosers, type ProfitReport, type ProfitRow } from "../../lib/offerMargin";
import { bodyOf, type Draft } from "../../lib/offerText";
import { profits, type Prices } from "../../lib/profit";
import "./offer-profit.css";

/* ---- Today's profit, beside products while they are being chosen ---- */
const Margins = createContext<Map<number, Prices>>(new Map());
export function MarginsProvider({ children }: { children: React.ReactNode }) {
  const query = useQuery({ queryKey: ["offer-margins"], queryFn: () => api<(Prices & { variant_id: number })[]>("/admin/offers/margins"), select: (rows) => new Map(rows.map((x) => [x.variant_id, x as Prices])) });
  return <Margins value={query.data ?? new Map()}>{children}</Margins>;
}

/** The lowest profit these sizes make at their normal prices. */
export function Margin({ sizes }: { sizes: number[] }) {
  const all = useContext(Margins), known = sizes.flatMap((id) => all.get(id) ?? []);
  if (!known.length) return null;
  const rows = known.flatMap((p) => profits(p)?.rows ?? []);
  if (!rows.length) return <span className="margin none">Cost not set</span>;
  const low = Math.min(...rows.map((r) => r.percent)), high = Math.max(...rows.map((r) => r.percent));
  return low < 0 ? <span className="margin loss"><TrendingDown fontSize="inherit" />Below cost</span> : <span className="margin">{low === high ? low : `${low}–${high}`}% profit</span>;
}

/* ---- What the offer leaves ---- */
export function useProfit(draft: Draft) {
  const found = probe(draft);
  const body = found && JSON.stringify({ ...bodyOf(found.draft), name: "Offer", code: null, starts_at: null, ends_at: null, ...(draft.customer_group === "selected" && !draft.customer_mobiles.length ? { customer_group: "all" } : {}) });
  const [asked, setAsked] = useState(body);
  useEffect(() => { const timer = setTimeout(() => setAsked(body), 350); return () => clearTimeout(timer); }, [body]);
  const query = useQuery({ queryKey: ["offer-profit", asked], queryFn: () => post<ProfitReport>("/admin/offers/profit", JSON.parse(asked!)), enabled: !!body && asked === body, retry: false, placeholderData: keepPreviousData });
  const settled = asked === body && !query.isPlaceholderData;
  return { report: body && !query.isError ? query.data : undefined, bare: !!found?.bare, settled, error: body && query.isError ? query.error : null, retry: () => void query.refetch() };
}
export type ProfitCheck = ReturnType<typeof useProfit>;

const count = (n: number) => `${n} ${n === 1 ? "product" : "products"}`;

/** The answer in one line, also shown beside the Save button. */
export function Verdict({ check, combo }: { check: ProfitCheck; combo: boolean }) {
  const r = check.report;
  if (!r || check.bare) return null;
  if (r.loss) return <p className="verdict loss" role="status"><TrendingDown /><span><strong>{combo ? "This combo loses money" : `Loses money on ${count(r.loss)}`}</strong>An offer that loses money cannot be switched on.</span></p>;
  if (r.unknown) return <p className="verdict unknown" role="status"><HelpOutlined /><span><strong>{r.safe ? `${count(r.unknown)} not checked` : "Profit not checked"}</strong>{r.safe ? `No loss on the other ${r.safe}. ` : ""}Cost price missing.</span></p>;
  if (r.safe) return <p className="verdict safe" role="status"><VerifiedUserOutlined /><span><strong>No loss</strong>{combo ? "The combo price covers its cost." : r.safe === 1 ? "The product still covers its cost." : `All ${r.safe} products still cover their cost.`}</span></p>;
  return null;
}

/** Two bars on one scale: the profit now, and what the offer leaves of it. */
function Row({ row, bare, scale }: { row: ProfitRow; bare: boolean; scale: number }) {
  const wide = (x: string | null) => `${Math.max(0, Math.min(100, (Number(x ?? 0) / scale) * 100))}%`, already = Number(row.before) < 0;
  if (row.state === "unknown") return <li className="unknown"><div><strong>{row.name}</strong><span>{row.customer} {money(row.price)}</span></div><p>Cost not set, so its profit is not known</p></li>;
  return (
    <li className={bare ? "" : row.state}>
      <div><strong>{row.name}</strong><span>{row.customer} {bare ? money(row.price) : <><s>{money(row.price)}</s> {money(row.after_price!)}</>}</span></div>
      <div className="profit-bar" aria-hidden="true"><i style={{ width: wide(row.before) }} />{!bare && <b style={{ width: row.state === "loss" ? "100%" : wide(row.after) }} />}</div>
      <p>
        <span>Cost {money(row.cost!)}</span>
        {bare ? <span className="now">{row.before}% profit</span> : <span className="now"><span>{row.before}%</span> → <strong>{row.state === "loss" ? `loses ${money(-Number(row.profit))} each` : `${row.after}% profit`}</strong></span>}
      </p>
      {!bare && row.companion && <p>Counted together with {row.companion}</p>}
      {already && <p>Its normal {row.customer.toLowerCase()} price is already below cost.</p>}
    </li>
  );
}

export function ProfitPanel({ draft, check, onChange }: { draft: Draft; check: ProfitCheck; onChange: (draft: Draft) => void }) {
  const { catalogue } = useApp(), [all, setAll] = useState(false), { report: r, bare } = check, combo = draft.discount_type === "combo";
  if (check.error) return <Alert severity="warning" action={<Button color="inherit" size="small" onClick={check.retry}>Retry</Button>}>The profit could not be checked. {check.error.message}</Alert>;
  if (!r || !(r.rows.length || r.total)) return null;
  const safer = bare ? null : saferDraft(draft, r), rest = bare ? null : withoutLosers(draft, r, catalogue);
  const shown = all ? r.rows : r.rows.slice(0, 6), scale = Math.max(1, ...r.rows.map((x) => Number(x.before ?? 0))), listed = r.safe + r.loss + r.unknown, t = r.total;
  return (
    <Paper variant="outlined" component="section" className="offer-profit" aria-busy={!check.settled}>
      <h2>{bare ? "Your profit today" : "Your profit with this offer"}</h2>
      <Verdict check={check} combo={combo} />
      {(safer || rest) && <div className="profit-fixes">
        {safer && <Button variant="contained" disabled={!check.settled} startIcon={<AutoFixHigh />} onClick={() => onChange(safer.draft)}>{safer.label}</Button>}
        {rest && <Button variant="outlined" disabled={!check.settled} startIcon={<RemoveShoppingCartOutlined />} onClick={() => onChange(rest)}>Take out the {r.loss === 1 ? "losing product" : `${r.loss} losing products`}</Button>}
        {safer && <small>{combo ? "At that price you only get your cost back." : "That is the most you can give: the product with the least profit then only covers its cost."}</small>}
      </div>}
      {t && <dl className={"profit-total" + (r.loss && !bare ? " loss" : "")}>
        <div><dt>Goods cost you</dt><dd>{t.cost === null ? "Not known" : money(t.cost)}</dd></div>
        <div><dt>Usual {t.customer.toLowerCase()} price</dt><dd>{money(t.usual)}</dd></div>
        {!bare && <div><dt>Customer pays</dt><dd>{money(t.pays)}</dd></div>}
        <div className="left"><dt>{Number(t.profit) < 0 ? "You lose" : "You earn"}</dt><dd key={t.profit}>{t.profit === null ? "Not known" : `${money(Math.abs(Number(t.profit)))}${Number(t.profit) < 0 ? "" : ` (${t.percent}%)`}`}</dd></div>
      </dl>}
      <ul className="profit-rows">
        {shown.map((row) => row.state === "item"
          ? <li key={row.variant_id}><div><strong>{row.quantity} × {row.name}</strong><span>{money(row.price)} each</span></div><p><span>{row.cost === null ? "Cost not set" : `Cost ${money(row.cost)}`}</span>{row.before !== null && <span className="now">{row.before}% profit alone</span>}</p></li>
          : <Row key={row.variant_id} row={row} bare={bare} scale={scale} />)}
      </ul>
      {r.rows.length > 6 && <Button onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${listed > r.rows.length ? `the first ${r.rows.length} of ${listed}` : `all ${listed}`}`}</Button>}
      {!bare && !combo && r.safe + r.loss > 0 && <p className="profit-note">Each product is checked on the smallest bill that gets this offer, where it earns the least.</p>}
      {!!r.unknown && <p className="profit-note">{combo ? "Some goods have no cost price." : `${count(r.unknown)} ${r.unknown === 1 ? "has" : "have"} no cost price.`} <a href="/workspace/products" target="_blank" rel="noreferrer">Fill in cost prices</a> (opens a new tab), then this check covers them too.</p>}
    </Paper>
  );
}
