import { useEffect, useRef, useState } from "react";
import { Alert, Autocomplete, Button, Chip, FormControlLabel, IconButton, MenuItem, Paper, Switch, TextField } from "@mui/material";
import Add from "@mui/icons-material/Add";
import ArrowBack from "@mui/icons-material/ArrowBack";
import Check from "@mui/icons-material/Check";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import TrendingDown from "@mui/icons-material/TrendingDown";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, money, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import { PageControls, usePagedList } from "../../components/pagination";
import { categoriesOf } from "../../store/StoreHeader";
import { useScroller } from "../../store/useScroller";
import type { Branch } from "../../lib/types";
import { blank, bodyOf, changeKind, channelText, conditions, dealProblem, draftOf, groupText, headline, namer, problemOf, sentence, type Channel, type Draft, type Group, type Kind, type Offer, toggleSeller, hasSeller, type PublicOffer, type SlowSeller, type Tier } from "../../lib/offerText";
import { MarginsProvider, Margin, ProfitPanel, Verdict, useProfit } from "./OfferProfit";
import { CustomersField, ProductField, ProductsField } from "./OfferFields";
import { OfferArt, Ticket } from "./OfferTicket";
import { Heading } from "../shared";
import { Choice } from "../pos/posParts";
import "../pos/pos.css";

const kinds: { id: Kind; name: string; text: string }[] = [
  { id: "percent", name: "Percent off", text: "10% off rice" },
  { id: "fixed", name: "Rupees off", text: "₹50 off a big bill" },
  { id: "buy_get", name: "Buy and get free", text: "Buy 2, get 1 free" },
  { id: "combo", name: "Combo price", text: "Rice and oil for one price" },
  { id: "tiers", name: "Spend more, save more", text: "Bigger bill, bigger saving" },
];
const states: Record<Offer["state"], string> = { active: "Running", paused: "Paused", scheduled: "Starts later", expired: "Ended", exhausted: "All used" };

function KindCards({ value, onChange }: { value?: Kind; onChange: (kind: Kind) => void }) {
  return (
    <div className="offer-kinds" role="group" aria-label="Kind of offer">
      {kinds.map((k) => <button type="button" key={k.id} aria-pressed={value === undefined ? undefined : value === k.id} onClick={() => onChange(k.id)}><OfferArt kind={k.id} /><strong>{k.name}</strong><small>{k.text}</small></button>)}
    </div>
  );
}

type Example = { lines: { name: string; unit: string; quantity: string; line_total: string }[]; subtotal: string; saving: string; total: string; profit: { amount: string; percent: string } | null; note: string };

/** A small paper bill, priced by the server exactly like a real one. */
function ExampleBill({ draft }: { draft: Draft }) {
  const body = JSON.stringify({ ...bodyOf(draft), name: "Example", code: null, starts_at: null, ends_at: null, customer_group: draft.customer_group === "wholesaler" ? "wholesaler" : "all", customer_mobiles: [] });
  const [asked, setAsked] = useState(body), waiting = dealProblem(draft);
  useEffect(() => { const timer = setTimeout(() => setAsked(body), 350); return () => clearTimeout(timer); }, [body]);
  const query = useQuery({ queryKey: ["offer-example", asked], queryFn: () => post<Example>("/admin/offers/example", JSON.parse(asked)), enabled: !waiting && asked === body, retry: false, placeholderData: keepPreviousData });
  if (waiting) return <p className="offer-wait">{waiting}</p>;
  if (query.isError) return <Alert severity="warning">{query.error.message}</Alert>;
  if (!query.data) return <p className="offer-wait">Working out an example…</p>;
  const { lines, subtotal, saving, total, profit, note } = query.data;
  return (
    <>
      <div className="offer-bill" aria-label="Example bill" role="status">
        <h3>Example bill</h3>
        {lines.map((x, i) => <div key={i}><span>{x.quantity} × {x.name}</span><span>{money(x.line_total)}</span></div>)}
        <hr />
        <div><span>Usual total</span><span>{money(subtotal)}</span></div>
        <div className="less"><span>Offer</span><span>−{money(saving)}</span></div>
        <div className="pays"><span>Customer pays</span><strong key={total}>{money(total)}</strong></div>
        {profit && <div className={Number(profit.amount) < 0 ? "earns loss" : "earns"}><span>{Number(profit.amount) < 0 ? "You lose" : "You earn"}</span><span>{money(Math.abs(Number(profit.amount)))}{Number(profit.amount) < 0 ? "" : ` (${profit.percent}%)`}</span></div>}
      </div>
      {note && <Alert severity="warning">{note}</Alert>}
    </>
  );
}

/** Goods that hardly move, ready to be put into the offer with one tap. */
function SlowSellers({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const [days, setDays] = useState(30), branches = draft.branch_ids;
  const query = useQuery({ queryKey: ["slow-products", days, branches], queryFn: () => api<SlowSeller[]>(`/admin/offers/slow-products?${new URLSearchParams([["days", String(days)], ...branches.map((b) => ["branch_id", String(b)])])}`), placeholderData: keepPreviousData });
  const { track, edges, measure, slide } = useScroller(query.data?.length ?? 0);
  const arrived = (x: string) => new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <section className="slow" aria-label="Slow sellers">
      <div className="slow-head">
        <div><h2>Slow sellers</h2><p>In stock but selling the least{branches.length ? " at the chosen branches" : ""}. Tap one to {draft.discount_type === "combo" ? "add it to the combo" : "put it in this offer"}.</p></div>
        <TextField select size="small" label="Sales in the last" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[30, 60, 90, 180].map((d) => <MenuItem key={d} value={d}>{d} days</MenuItem>)}</TextField>
      </div>
      {query.isError && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={() => void query.refetch()}>Retry</Button>}>{query.error.message}</Alert>}
      {query.data && !query.data.length && <p className="offer-wait">Nothing is selling slowly. Every product in stock is moving well.</p>}
      {!!query.data?.length && <div className="rail-body">
        {!edges.start && <IconButton className="rail-arrow left" aria-label="Show earlier slow sellers" onClick={() => slide(-1)}><ChevronLeft /></IconButton>}
        <div className="rail-track" ref={track} onScroll={measure}>
          {query.data.map((s) => {
            const on = hasSeller(draft, s);
            return (
              <button type="button" key={s.variant_id} aria-pressed={on} onClick={() => onChange(toggleSeller(draft, s))}>
                <strong>{s.name}</strong>
                <span className="slow-sold">{Number(s.sold) ? `${quantity(s.sold)} ${s.unit} sold` : "No sales"}{s.since ? ` since it came on ${arrived(s.since)}` : ` in ${days} days`}</span>
                <span>{quantity(s.stock)} {s.unit} in stock, worth {money(s.value)}</span>
                <Margin sizes={[s.variant_id]} />
                <span className="slow-add">{on ? <><Check fontSize="small" />In this offer</> : <><Add fontSize="small" />Add to offer</>}</span>
              </button>
            );
          })}
        </div>
        {!edges.end && <IconButton className="rail-arrow right" aria-label="Show more slow sellers" onClick={() => slide(1)}><ChevronRight /></IconButton>}
      </div>}
    </section>
  );
}

function Builder({ start, id, branches, close }: { start: Draft; id: number | null; branches: Branch[]; close: () => void }) {
  const { catalogue, notify } = useApp(), qc = useQueryClient();
  const [draft, setDraft] = useState(start), [busy, setBusy] = useState(false), [error, setError] = useState(""), [tried, setTried] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, []);
  const set = (part: Partial<Draft>) => { setDraft((d) => ({ ...d, ...part })); setError(""); };
  const check = useProfit(draft);
  const kind = draft.discount_type, names = namer(catalogue), wrong = problemOf(draft), body = bodyOf(draft);
  const shown = { ...body, id: 0 } as PublicOffer, changed = JSON.stringify(draft) !== JSON.stringify(start);
  const step = (i: number, part: Partial<Tier>) => set({ tiers: draft.tiers.map((t, n) => (n === i ? { ...t, ...part } : t)) });
  const line = (i: number, part: Partial<Draft["combo"][number]>) => set({ combo: draft.combo.map((x, n) => (n === i ? { ...x, ...part } : x)) });
  const field = (name: keyof Draft, label: string, extra: { required?: boolean; helperText?: string; step?: number; max?: number } = {}) => (
    <TextField type="number" label={label} required={extra.required} value={draft[name] as string} helperText={extra.helperText} onChange={(e) => set({ [name]: e.target.value })} slotProps={{ htmlInput: { min: extra.step === 1 ? 1 : 0, step: extra.step ?? "any", max: extra.max } }} />
  );
  async function save() {
    setTried(true);
    if (wrong) return;
    setBusy(true); setError("");
    try {
      await api(`/admin/offers${id ? "/" + id : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-offers"] }), qc.invalidateQueries({ queryKey: ["offers"] }), qc.invalidateQueries({ queryKey: ["offer-customers"] })]);
      notify(`${body.name} is saved${body.active ? "" : " and paused"}.`);
      close();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <form className="offer-builder" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <header>
        <IconButton aria-label="Back to all offers" onClick={() => { if (!changed || window.confirm("Leave without saving this offer?")) close(); }}><ArrowBack /></IconButton>
        <h1 ref={top} tabIndex={-1}>{id ? "Change offer" : "New offer"}</h1>
      </header>
      <KindCards value={kind} onChange={(k) => { setDraft(changeKind(draft, k)); setError(""); }} />
      <SlowSellers draft={draft} onChange={(d) => { setDraft(d); setError(""); }} />
      <div className="offer-columns">
        <div className="offer-form">
          <Paper variant="outlined" component="section">
            <h2>The deal</h2>
            {kind === "percent" && <div className="offer-row">{field("value", "Percent off (%)", { required: true, max: 99 })}{field("min_spend", "Only when they spend (₹)", { helperText: "Leave empty for any amount" })}{field("max_discount", "Most they can save (₹)", { helperText: "Leave empty for no limit" })}</div>}
            {kind === "fixed" && <>
              <Choice label="Take it off" name="per-item" value={draft.per_item ? "each" : "once"} onChange={(x) => set({ per_item: x === "each" })} options={[{ value: "once", label: "Once per bill" }, { value: "each", label: "Every item" }]} />
              <div className="offer-row">{field("value", draft.per_item ? "Rupees off each (₹)" : "Rupees off (₹)", { required: true })}{field("min_spend", "Only when they spend (₹)", { helperText: "Leave empty for any amount" })}{draft.per_item && field("max_discount", "Most they can save (₹)", { helperText: "Leave empty for no limit" })}</div>
            </>}
            {kind === "buy_get" && <>
              <Choice label="What do they get?" name="how" value={draft.how} onChange={(how) => set({ how })} options={[{ value: "same", label: "More of the same item" }, { value: "mix", label: "Any mix, cheapest one" }, { value: "other", label: "A different product" }]} />
              <div className="offer-row">{field("buy_quantity", "They buy", { required: true })}{field("get_quantity", "They get", { required: true })}{field("value", "Discount on what they get (%)", { required: true, max: 100, helperText: Number(draft.value) === 100 ? "100% means free" : "Use 100 for free" })}</div>
              {draft.how === "other" && <ProductsField label="Product they get" catalogue={catalogue} value={{ product_ids: draft.get_product_ids, variant_ids: draft.get_variant_ids }} onChange={(x) => set({ get_product_ids: x.product_ids, get_variant_ids: x.variant_ids })} />}
              <div className="offer-row">{field("max_per_bill", "Most times on one bill", { step: 1, helperText: "Leave empty for no limit" })}</div>
            </>}
            {kind === "combo" && <>
              {draft.combo.map((x, i) => (
                <div className="offer-line" key={i}>
                  <ProductField label={`Item ${i + 1}`} catalogue={catalogue} product={x.product_id} size={x.variant_id} onChange={(product_id, variant_id) => line(i, { product_id, variant_id })} />
                  <TextField type="number" label="Quantity" value={x.quantity} onChange={(e) => line(i, { quantity: e.target.value })} slotProps={{ htmlInput: { min: 0, step: "any" } }} />
                  <IconButton aria-label={`Remove item ${i + 1}`} disabled={draft.combo.length < 2} onClick={() => set({ combo: draft.combo.filter((_, n) => n !== i) })}><DeleteOutlined /></IconButton>
                </div>
              ))}
              {draft.combo.length < 10 && <Button className="offer-more" startIcon={<Add />} onClick={() => set({ combo: [...draft.combo, { product_id: null, variant_id: null, quantity: "1" }] })}>Add another item</Button>}
              <div className="offer-row">{field("value", "Price for all of them (₹)", { required: true })}{field("max_per_bill", "Most combos on one bill", { step: 1, helperText: "Leave empty for no limit" })}</div>
            </>}
            {kind === "tiers" && <>
              {draft.tiers.map((t, i) => (
                <div className="offer-line" key={i}>
                  <TextField type="number" label="When they spend (₹)" value={t.spend} onChange={(e) => step(i, { spend: e.target.value })} slotProps={{ htmlInput: { min: 0, step: "any" } }} />
                  <TextField type="number" label="They save" value={t.value} onChange={(e) => step(i, { value: e.target.value })} slotProps={{ htmlInput: { min: 0, step: "any" } }} />
                  <TextField select label="In" value={t.kind} onChange={(e) => step(i, { kind: e.target.value as Tier["kind"] })}><MenuItem value="fixed">Rupees</MenuItem><MenuItem value="percent">Percent</MenuItem></TextField>
                  <IconButton aria-label={`Remove step ${i + 1}`} disabled={draft.tiers.length < 2} onClick={() => set({ tiers: draft.tiers.filter((_, n) => n !== i) })}><DeleteOutlined /></IconButton>
                </div>
              ))}
              {draft.tiers.length < 10 && <Button className="offer-more" startIcon={<Add />} onClick={() => set({ tiers: [...draft.tiers, { spend: "", kind: draft.tiers[draft.tiers.length - 1].kind, value: "" }] })}>Add another step</Button>}
            </>}
          </Paper>

          {kind !== "combo" && <Paper variant="outlined" component="section">
            <h2>{kind === "buy_get" ? "What do they buy?" : "On which products?"}</h2>
            <Choice label="" name="scope" value={draft.chosen ? "some" : "all"} onChange={(x) => set({ chosen: x === "some" })} options={[{ value: "all", label: "Everything" }, { value: "some", label: "Chosen products" }]} />
            {draft.chosen && <>
              <ProductsField label="Products" catalogue={catalogue} value={draft} onChange={set} />
              <Autocomplete multiple disableCloseOnSelect options={categoriesOf(catalogue)} value={draft.categories} onChange={(_, categories) => set({ categories })} renderInput={(p) => <TextField {...p} label="Whole product groups" helperText="Products added to these groups later are included too." />} />
            </>}
          </Paper>}

          <ProfitPanel draft={draft} check={check} onChange={(d) => { setDraft(d); setError(""); }} />

          <Paper variant="outlined" component="section">
            <h2>For whom and where?</h2>
            <div className="offer-row">
              <TextField select label="Customers" value={draft.customer_group} onChange={(e) => set({ customer_group: e.target.value as Group })} helperText={draft.customer_group === "new" ? "People who have never bought from CHINNU" : undefined}>{(Object.keys(groupText) as Group[]).map((g) => <MenuItem key={g} value={g}>{groupText[g]}</MenuItem>)}</TextField>
              <TextField select label="Works at" value={draft.channel} onChange={(e) => set({ channel: e.target.value as Channel })}>{(Object.keys(channelText) as Channel[]).map((c) => <MenuItem key={c} value={c}>{channelText[c]}</MenuItem>)}</TextField>
            </div>
            {draft.customer_group === "selected" && <CustomersField offerId={id} value={draft.customer_mobiles} onChange={(customer_mobiles) => set({ customer_mobiles })} />}
            <Autocomplete multiple disableCloseOnSelect options={branches} value={branches.filter((b) => draft.branch_ids.includes(b.id))} getOptionLabel={(b) => b.name} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, items) => set({ branch_ids: items.map((b) => b.id) })} renderInput={(p) => <TextField {...p} label="Branches" helperText="Leave empty for all branches" />} />
          </Paper>

          <Paper variant="outlined" component="section">
            <h2>When and how?</h2>
            <Choice label="" name="mode" value={draft.voucher ? "code" : "auto"} onChange={(x) => set({ voucher: x === "code" })} options={[{ value: "auto", label: "Applies by itself" }, { value: "code", label: "Needs a code" }]} />
            {draft.voucher && <TextField required label="Code" value={draft.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} slotProps={{ htmlInput: { maxLength: 40 } }} helperText="For example WELCOME50. It is not shown in the shop, so tell your customers." />}
            <div className="offer-row">
              <TextField type="datetime-local" label="Starts" value={draft.starts_at} onChange={(e) => set({ starts_at: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} helperText="Leave empty to start now" />
              <TextField type="datetime-local" label="Ends" value={draft.ends_at} onChange={(e) => set({ ends_at: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} helperText="Leave empty for no end" />
            </div>
            <div className="offer-row">{field("per_customer_limit", "Uses per customer", { step: 1, helperText: "Leave empty for no limit" })}{field("total_limit", "Uses in all", { step: 1, helperText: "Leave empty for no limit" })}</div>
          </Paper>
        </div>

        <aside className="offer-preview">
          <TextField label="Offer name" value={draft.name} placeholder={headline(body)} onChange={(e) => set({ name: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 120 } }} helperText="Shown on bills and in the shop" />
          <Ticket kind={kind} big={headline(body)} name={body.name}>{!dealProblem(draft) && <p>{sentence(shown, names)}</p>}</Ticket>
          <ExampleBill draft={draft} />
          <Verdict check={check} combo={kind === "combo"} />
          <FormControlLabel control={<Switch checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />} label={draft.active ? "Offer is on" : "Offer is paused"} />
          {tried && wrong && <Alert severity="warning">{wrong}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={busy}>{busy ? "Saving…" : "Save offer"}</Button>
        </aside>
      </div>
    </form>
  );
}

export default function Offers({ branches }: { branches: Branch[] }) {
  const { catalogue, notify } = useApp(), qc = useQueryClient();
  const [open, setOpen] = useState<{ draft: Draft; id: number | null } | null>(null), [busy, setBusy] = useState(false);
  const query = usePagedList<Offer>({ queryKey: ["admin-offers"], url: "/admin/offers" });
  const names = namer(catalogue), branch = (id: number) => branches.find((b) => b.id === id)?.name ?? "a closed branch";
  if (open) return <MarginsProvider><Builder start={open.draft} id={open.id} branches={branches} close={() => setOpen(null)} /></MarginsProvider>;
  async function toggle(o: Offer) {
    setBusy(true);
    try {
      await api(`/admin/offers/${o.id}`, { method: "PUT", body: JSON.stringify({ ...bodyOf(draftOf(o)), active: !o.active }) });
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-offers"] }), qc.invalidateQueries({ queryKey: ["offers"] })]);
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  }
  const empty = !query.isPending && !query.isError && !query.data.length;
  return (
    <>
      <Heading title="Offers" subtitle="Each bill gets the one offer that saves the customer the most, at the counter and online." action={!empty && <Button variant="contained" startIcon={<Add />} onClick={() => setOpen({ draft: blank("percent"), id: null })}>New offer</Button>} />
      {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Retry</Button>}>{query.error.message}</Alert>}
      {empty && <section className="offer-first"><h2>What kind of offer do you want to give?</h2><KindCards onChange={(kind) => setOpen({ draft: blank(kind), id: null })} /></section>}
      <div className="offer-list">
        {query.data.map((o) => (
          <Ticket key={o.id} kind={o.discount_type} big={headline(o)} name={o.name} quiet={o.state !== "active"}>
            <Chip size="small" className={"offer-state " + o.state} label={states[o.state]} />
            <p>{sentence(o, names)}</p>
            <ul>{o.code && <li className="code">Code {o.code}</li>}{conditions(o, branch).map((x) => <li key={x}>{x}</li>)}</ul>
            {!!o.losing && <p className="offer-loss"><TrendingDown /><span>{o.discount_type === "combo" ? "Loses money at today’s cost." : `Loses money on ${o.losing} ${o.losing === 1 ? "product" : "products"} at today’s cost.`} Change or pause it.</span></p>}
            <p className="offer-used">{o.uses ? <>Used {o.uses} {o.uses === 1 ? "time" : "times"} · customers saved <strong>{money(o.saved)}</strong></> : "Not used yet"}</p>
            <div className="offer-acts">
              <Button size="small" disabled={busy} onClick={() => setOpen({ draft: draftOf(o), id: o.id })} aria-label={`Change ${o.name}`}>Change</Button>
              <Button size="small" disabled={busy} onClick={() => setOpen({ draft: { ...draftOf(o), name: o.name === headline(o) ? "" : `${o.name} copy`.slice(0, 120), code: "" }, id: null })} aria-label={`Copy ${o.name}`}>Copy</Button>
              <Button size="small" disabled={busy} onClick={() => void toggle(o)} aria-label={`${o.active ? "Pause" : "Turn on"} ${o.name}`}>{o.active ? "Pause" : "Turn on"}</Button>
            </div>
          </Ticket>
        ))}
      </div>
      {!!query.data.length && <PageControls pager={query.pager} />}
    </>
  );
}
