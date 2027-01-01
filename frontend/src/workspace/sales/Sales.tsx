import { useState } from "react";
import { PageControls, usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { key, money, post, quantity, date } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order, Sale } from "../../lib/types";
import { DataTable, Status, Heading } from "../shared";
import { Receipt, OnlineReceipt } from "./receipts";
import type { ReturnExchangeResult, ExchangeQuote } from "./receipts";

export function Sales({ branch }: { branch: number }) {
  const { user, catalogue, notify } = useApp(),
    qc = useQueryClient();
  const [channel, setChannel] = useState<"pos" | "online" | "exchange">("pos"),
    [receipt, setReceipt] = useState<Sale | null>(null),
    [onlineReceipt, setOnlineReceipt] = useState<Order | null>(null),
    [search, setSearch] = useState(""),
    [lookupSearch, setLookupSearch] = useState(""),
    [selected, setSelected] = useState<Sale | null>(null),
    [item, setItem] = useState(0),
    [returnQty, setReturnQty] = useState("1"),
    [condition, setCondition] = useState<"sellable" | "damaged">("sellable"),
    [reason, setReason] = useState(""),
    [method, setMethod] = useState<"cash" | "card" | "upi">("cash"),
    [replacementVariant, setReplacementVariant] = useState(""),
    [replacementQty, setReplacementQty] = useState("1"),
    [replacements, setReplacements] = useState<
      { variant_id: number; quantity: number; name: string }[]
    >([]),
    [quote, setQuote] = useState<ExchangeQuote | null>(null),
    [cashReceived, setCashReceived] = useState(""),
    [result, setResult] = useState<ReturnExchangeResult | null>(null),
    [busy, setBusy] = useState(false);
  const query = usePagedList<Sale>({queryKey:["sales",branch],url:branch?`/sales?branch_id=${branch}`:"/sales"});
  const onlineSales = usePagedList<Order>({queryKey:["online-sales",branch],url:branch?`/online-sales?branch_id=${branch}`:"/online-sales"});
  const exchangeReceipts = usePagedList<ReturnExchangeResult>({queryKey:["return-exchanges",branch,"exchange"],url:`/return-exchanges?${branch?`branch_id=${branch}&`:""}kind=exchange`});
  const variants = catalogue.flatMap((p) =>
    p.variants.map((v) => ({ ...v, name: p.name + " · " + v.label })),
  );
  const receiptMatches=usePagedList<Sale>({queryKey:["return-sales",branch,lookupSearch],url:`/return-sales?${branch?`branch_id=${branch}&`:""}q=${encodeURIComponent(lookupSearch||"---")}`,enabled:!!lookupSearch});
  const matches=receiptMatches.data;
  async function findSales() {
    if(lookupSearch===search.trim())await receiptMatches.refetch();
    else setLookupSearch(search.trim());
  }
  function start(s: Sale) {
    const first = s.items.find((i) => Number(i.quantity) > Number(i.returned));
    setSelected(s);
    setItem(first?.id || 0);
    setReturnQty(
      first ? String(Number(first.quantity) - Number(first.returned)) : "1",
    );
    setReplacements([]);
    setReason("");
    setCondition("sellable");
    setQuote(null);
    setCashReceived("");
  }
  function addReplacement() {
    const v = variants.find((x) => x.id === Number(replacementVariant));
    if (!v || Number(replacementQty) <= 0) return;
    setReplacements((current) =>
      current.some((x) => x.variant_id === v.id)
        ? current.map((x) =>
            x.variant_id === v.id
              ? { ...x, quantity: x.quantity + Number(replacementQty) }
              : x,
          )
        : [
            ...current,
            {
              variant_id: v.id,
              quantity: Number(replacementQty),
              name: v.name,
            },
          ],
    );
    setReplacementVariant("");
    setReplacementQty("1");
  }
  const fingerprint = JSON.stringify({
    item,
    returnQty,
    condition,
    replacements: replacements.map(({ variant_id, quantity }) => ({
      variant_id,
      quantity,
    })),
    method,
    reason,
  });
  const requestBody = (withCash: boolean) => ({
    returns: [{ item_id: item, quantity: returnQty, condition }],
    replacements: replacements.map(({ variant_id, quantity }) => ({
      variant_id,
      quantity,
    })),
    settlement_method: method,
    reason,
    ...(withCash && method === "cash" && quote && Number(quote.amount_due) > 0
      ? { amount_tendered: cashReceived }
      : {}),
  });
  async function review() {
    if (!selected || !item) return;
    setBusy(true);
    try {
      const totals = await post<Omit<ExchangeQuote, "fingerprint">>(
        `/sales/${selected.id}/return-exchange/quote`,
        requestBody(false),
      );
      setQuote({ ...totals, fingerprint });
      setCashReceived("");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function process() {
    if (!selected || !item || !quote || quote.fingerprint !== fingerprint)
      return;
    setBusy(true);
    try {
      const transaction = await post<ReturnExchangeResult>(
        `/sales/${selected.id}/return-exchange`,
        requestBody(true),
        key(),
      );
      setResult(transaction);
      setSelected(null);
      setLookupSearch("");
      setSearch("");
      await qc.invalidateQueries();
      notify(
        transaction.kind === "exchange"
          ? "Exchange completed."
          : "Return and refund completed.",
      );
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Sales, returns & exchanges"
        subtitle="Find a purchase by receipt number or customer mobile, then process an authorised return or exchange."
      />
      <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: "wrap" }}>
        <Button
          variant={channel === "pos" ? "contained" : "outlined"}
          onClick={() => setChannel("pos")}
        >
          POS
        </Button>
        <Button
          variant={channel === "online" ? "contained" : "outlined"}
          onClick={() => setChannel("online")}
        >
          Online orders
        </Button>
        <Button
          variant={channel === "exchange" ? "contained" : "outlined"}
          onClick={() => setChannel("exchange")}
        >
          Exchange receipts
        </Button>
      </Stack>
      {channel === "pos" && (
        <>
          {["admin", "manager"].includes(user!.role) && (
            <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField
                  fullWidth
                  label="Receipt number or customer mobile"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && search.trim().length >= 3)
                      void findSales();
                  }}
                />
                <Button
                  variant="contained"
                  disabled={busy || search.trim().length < 3}
                  onClick={() => void findSales()}
                >
                  Find purchase
                </Button>
              </Stack>
              {receiptMatches.isFetching&&<Typography sx={{mt:1}}>Loading matching receipts…</Typography>}
              {receiptMatches.isError&&<Alert severity="error">{receiptMatches.error.message}</Alert>}
              {!!lookupSearch&&!receiptMatches.isFetching&&!matches.length&&!receiptMatches.isError&&<Alert severity="info">No matching receipt was found.</Alert>}
              {matches.length > 0 && (
                <Stack spacing={1} sx={{ mt: 2 }}>
                  {matches.map((s) => (
                    <Button
                      key={s.id}
                      variant="outlined"
                      onClick={() => start(s)}
                      sx={{ justifyContent: "space-between" }}
                    >
                      <span>
                        {s.number} · {s.customer_name} · {date(s.created_at)}
                      </span>
                      <span>{money(s.total)}</span>
                    </Button>
                  ))}
                </Stack>
              )}
              {!!lookupSearch&&<PageControls pager={receiptMatches.pager}/>}
            </Paper>
          )}
          {query.isError && (
            <Alert severity="error">{query.error.message}</Alert>
          )}
          <Typography variant="h6" sx={{ mb: 1 }}>
            POS sales receipts
          </Typography>
          <DataTable
            rows={query.data || []}
            columns={[
              {
                label: "Receipt",
                value: (s) => (
                  <>
                    <strong>{s.number}</strong>
                    {branch === 0 && (
                      <Typography variant="caption" display="block">
                        {s.branch_name}
                      </Typography>
                    )}
                  </>
                ),
              },
              {
                label: "Customer",
                value: (s) => (
                  <>
                    {s.customer_name}
                    <Typography variant="caption" display="block">
                      {s.customer_code}
                    </Typography>
                  </>
                ),
              },
              { label: "Date", value: (s) => date(s.created_at) },
              { label: "Total", value: (s) => money(s.total) },
              { label: "Returned", value: (s) => money(s.refunded) },
              {
                label: "Actions",
                value: (s) => (
                  <>
                    <Button onClick={() => setReceipt(s)}>Receipt</Button>
                    {["admin", "manager"].includes(user!.role) &&
                      Number(s.refunded) < Number(s.total) && (
                        <Button onClick={() => start(s)}>
                          Return / exchange
                        </Button>
                      )}
                  </>
                ),
              },
            ]}
          />
        </>
      )}
      {channel === "online" && (
        <>
          {onlineSales.isError && (
            <Alert severity="error">{onlineSales.error.message}</Alert>
          )}
          <Typography variant="h6" sx={{ mb: 1 }}>
            Online order receipts
          </Typography>
          <DataTable
            rows={onlineSales.data || []}
            columns={[
              {
                label: "Receipt",
                value: (o) => (
                  <>
                    <strong>{o.number}</strong>
                    {branch === 0 && (
                      <Typography variant="caption" display="block">
                        {o.branch_name}
                      </Typography>
                    )}
                  </>
                ),
              },
              { label: "Customer", value: (o) => o.customer_name },
              { label: "Date", value: (o) => date(o.created_at) },
              { label: "Method", value: (o) => o.method },
              {
                label: "Status",
                value: (o) => <Status value={o.display_status || o.status} />,
              },
              { label: "Total paid", value: (o) => money(o.total) },
              {
                label: "Actions",
                value: (o) => (
                  <Button onClick={() => setOnlineReceipt(o)}>Receipt</Button>
                ),
              },
            ]}
          />
        </>
      )}
      {channel === "exchange" && (
        <>
          {exchangeReceipts.isError && (
            <Alert severity="error">{exchangeReceipts.error.message}</Alert>
          )}
          <Typography variant="h6" sx={{ mb: 1 }}>
            Exchange receipts
          </Typography>
          <DataTable
            rows={exchangeReceipts.data || []}
            columns={[
              {
                label: "Receipt",
                value: (x) => (
                  <>
                    <strong>{x.number}</strong>
                    <Typography variant="caption" display="block">
                      Original: {x.original_receipt}
                    </Typography>
                    {branch === 0 && (
                      <Typography variant="caption" display="block">
                        {x.branch_name}
                      </Typography>
                    )}
                  </>
                ),
              },
              {
                label: "Customer",
                value: (x) => (
                  <>
                    {x.customer_name}
                    <Typography variant="caption" display="block">
                      {x.customer_code}
                    </Typography>
                  </>
                ),
              },
              { label: "Date", value: (x) => date(x.created_at) },
              { label: "Return credit", value: (x) => money(x.return_total) },
              { label: "New items", value: (x) => money(x.replacement_total) },
              {
                label: "Settlement",
                value: (x) => x.settlement_method.toUpperCase(),
              },
              {
                label: "Actions",
                value: (x) => (
                  <Button onClick={() => setResult(x)}>Receipt</Button>
                ),
              },
            ]}
          />
        </>
      )}
      <Receipt receipt={receipt} close={() => setReceipt(null)} />
      <OnlineReceipt
        order={onlineReceipt}
        close={() => setOnlineReceipt(null)}
      />
      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>Return or exchange · {selected?.number}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">
              Returned value uses the original receipt price. Replacement
              products use their current selling price. The backend calculates
              the final payment or refund.
            </Alert>
            <TextField
              select
              label="Product being returned"
              value={item || ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                setItem(id);
                const line = selected?.items.find((i) => i.id === id);
                if (line)
                  setReturnQty(
                    String(Number(line.quantity) - Number(line.returned)),
                  );
              }}
            >
              {selected?.items
                .filter((i) => Number(i.quantity) > Number(i.returned))
                .map((i) => (
                  <MenuItem key={i.id} value={i.id}>
                    {i.name} ·{" "}
                    {quantity(Number(i.quantity) - Number(i.returned))} {i.unit}{" "}
                    returnable
                  </MenuItem>
                ))}
            </TextField>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                type="number"
                label="Return quantity"
                value={returnQty}
                onChange={(e) => setReturnQty(e.target.value)}
                inputProps={{ min: 0.001, step: 0.001 }}
              />
              <TextField
                select
                fullWidth
                label="Returned condition"
                value={condition}
                onChange={(e) =>
                  setCondition(e.target.value as "sellable" | "damaged")
                }
              >
                <MenuItem value="sellable">Sellable · restore stock</MenuItem>
                <MenuItem value="damaged">Damaged · unsellable stock</MenuItem>
              </TextField>
            </Stack>
            <Divider />
            <Typography variant="subtitle2">
              Replacement products (optional)
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <TextField
                select
                fullWidth
                label="Replacement product"
                value={replacementVariant}
                onChange={(e) => setReplacementVariant(e.target.value)}
              >
                {variants.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    {v.name} · {money(v.price)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                type="number"
                label="Quantity"
                value={replacementQty}
                onChange={(e) => setReplacementQty(e.target.value)}
                sx={{ width: { xs: "100%", sm: 130 } }}
              />
              <Button
                variant="outlined"
                disabled={!replacementVariant || Number(replacementQty) <= 0}
                onClick={addReplacement}
              >
                Add
              </Button>
            </Stack>
            {replacements.map((r) => (
              <Stack
                key={r.variant_id}
                direction="row"
                justifyContent="space-between"
                alignItems="center"
              >
                <span>
                  {r.name} × {quantity(r.quantity)}
                </span>
                <Button
                  color="error"
                  onClick={() =>
                    setReplacements(
                      replacements.filter((x) => x.variant_id !== r.variant_id),
                    )
                  }
                >
                  Remove
                </Button>
              </Stack>
            ))}
            <TextField
              select
              label={
                replacements.length
                  ? "Balance payment / refund method"
                  : "Refund method"
              }
              value={method}
              onChange={(e) =>
                setMethod(e.target.value as "cash" | "card" | "upi")
              }
            >
              <MenuItem value="cash">Cash</MenuItem>
              <MenuItem value="card">Card</MenuItem>
              <MenuItem value="upi">UPI</MenuItem>
            </TextField>
            <TextField
              label="Return or exchange reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              multiline
              minRows={2}
            />
            {quote && quote.fingerprint !== fingerprint && (
              <Alert severity="warning">
                The exchange details changed. Review the totals again before
                completing.
              </Alert>
            )}
            {quote && quote.fingerprint === fingerprint && (
              <Paper variant="outlined" sx={{ p: 2 }}>
                <div className="total-line">
                  <span>Return credit</span>
                  <strong>{money(quote.return_total)}</strong>
                </div>
                {Number(quote.reward_restored || 0)>0 && <Alert severity="info">{money(quote.reward_restored || 0)} will be restored to the customer’s reward balance separately, not paid as cash.</Alert>}
                <div className="total-line">
                  <span>New items total</span>
                  <strong>{money(quote.replacement_total)}</strong>
                </div>
                {Number(quote.amount_due) > 0 ? (
                  <Alert severity="info">
                    Customer must pay {money(quote.amount_due)} by{" "}
                    {method.toUpperCase()}.
                  </Alert>
                ) : Number(quote.refund_due) > 0 ? (
                  <Alert severity="warning">
                    Return {money(quote.refund_due)} to the customer by{" "}
                    {method.toUpperCase()}.
                  </Alert>
                ) : (
                  <Alert severity="success">
                    Even exchange — no payment or refund.
                  </Alert>
                )}
                {method === "cash" && Number(quote.amount_due) > 0 && (
                  <TextField
                    fullWidth
                    type="number"
                    label="Actual cash received"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    inputProps={{ min: 0, step: 0.01 }}
                    error={
                      cashReceived !== "" &&
                      Number(cashReceived) < Number(quote.amount_due)
                    }
                    helperText={
                      cashReceived === ""
                        ? "Required before completion"
                        : Number(cashReceived) < Number(quote.amount_due)
                          ? `Cash is ${money(Number(quote.amount_due) - Number(cashReceived))} short`
                          : "The change is calculated and recorded for you"
                    }
                    sx={{ mt: 2 }}
                  />
                )}
              </Paper>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>Cancel</Button>
          <Button
            disabled={
              busy ||
              !item ||
              Number(returnQty) <= 0 ||
              reason.trim().length < 3
            }
            onClick={() => void review()}
          >
            Review totals
          </Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              !quote ||
              quote.fingerprint !== fingerprint ||
              (method === "cash" &&
                Number(quote.amount_due) > 0 &&
                (cashReceived === "" ||
                  Number(cashReceived) < Number(quote.amount_due)))
            }
            onClick={() => void process()}
          >
            {replacements.length
              ? "Complete exchange"
              : "Complete return & refund"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!result}
        onClose={() => setResult(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {result?.kind === "exchange" ? "Exchange receipt" : "Return receipt"}
        </DialogTitle>
        <DialogContent>
          {result && (
            <div className="print-receipt">
              <h2>CHINNU</h2>
              <p>
                {result.number}
                <br />
                {result.branch_gstin && <>{result.branch_name}<br />GSTIN {result.branch_gstin}<br /></>}
                Original: {result.original_receipt}
                <br />
                {result.customer_name} · {result.customer_code}
                <br />
                {date(result.created_at)}
              </p>
              <Divider />
              <Typography variant="subtitle2">RETURNED</Typography>
              {result.returned_items.map((x, i) => (
                <div className="total-line" key={i}>
                  <span>
                    {x.name} × {quantity(x.quantity)} {x.unit}
                    <br />
                    <small>{x.condition}</small>
                  </span>
                  <strong>{money(x.line_total)}</strong>
                </div>
              ))}
              {result.replacement_items.length > 0 && (
                <>
                  <Divider />
                  <Typography variant="subtitle2">NEW ITEMS</Typography>
                  {result.replacement_items.map((x, i) => (
                    <div className="total-line" key={i}>
                      <span>
                        {x.name} × {quantity(x.quantity)} {x.unit}
                      </span>
                      <strong>{money(x.line_total)}</strong>
                    </div>
                  ))}
                </>
              )}
              <Divider />
              <div className="total-line">
                <span>Return credit</span>
                <strong>{money(result.return_total)}</strong>
              </div>
              <div className="total-line">
                <span>New items total</span>
                <strong>{money(result.replacement_total)}</strong>
              </div>
              <div className="total-line">
                <strong>
                  {Number(result.amount_due) > 0
                    ? "Customer paid"
                    : Number(result.refund_due) > 0
                      ? "Refunded"
                      : "Even exchange"}
                </strong>
                <strong>
                  {money(
                    Number(result.amount_due) > 0
                      ? result.amount_due
                      : result.refund_due,
                  )}
                </strong>
              </div>
              {result.settlement_method === "cash" &&
                result.amount_tendered && (
                  <>
                    <div className="total-line">
                      <span>Cash received</span>
                      <strong>{money(result.amount_tendered)}</strong>
                    </div>
                    <div className="total-line">
                      <span>Balance returned</span>
                      <strong>{money(result.change_due)}</strong>
                    </div>
                  </>
                )}
              <p>
                Settlement: {result.settlement_method.toUpperCase()}
                <br />
                {result.reason}
              </p>
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResult(null)}>Close</Button>
          <Button variant="contained" onClick={() => window.print()}>
            Print
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
