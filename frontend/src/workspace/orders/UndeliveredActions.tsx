import { useState } from "react";
import { Alert, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { key, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order } from "../../lib/types";

/** Resolves a dispatched delivery whose goods came back to the branch. */
export default function UndeliveredActions({ order, onDone }: { order: Order; onDone?: () => void }) {
  const { notify } = useApp(), qc = useQueryClient();
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (order.method !== "delivery" || order.status !== "dispatched") return null;
  const paid = order.payment_status === "paid";
  async function resolve(action: "retry_delivery" | "cancel_delivery") {
    setBusy(true); setError("");
    try {
      await post(`/orders/${order.id}/transition`, { action, note: note.trim() }, key());
      await qc.invalidateQueries();
      notify(action === "retry_delivery" ? "Order is ready for another delivery attempt." : "Delivery cancelled and stock returned.");
      setNote(""); onDone?.();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  const disabled = busy || note.trim().length < 3;
  return <Paper variant="outlined" sx={{ p: 2 }}>
    <Typography variant="subtitle1">Could not be delivered?</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Use this once the goods are back at the branch. The full quantity returns to stock; record any damage separately in Inventory.</Typography>
    <TextField fullWidth label="What happened? (visible to the customer)" value={note} disabled={busy} onChange={e => setNote(e.target.value)} inputProps={{ maxLength: 500 }} />
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 1.5 }}>
      <Button variant="contained" disabled={disabled} onClick={() => void resolve("retry_delivery")}>Try delivery again</Button>
      <Button color="error" disabled={disabled || paid} onClick={() => void resolve("cancel_delivery")}>Cancel and return stock</Button>
    </Stack>
    {paid && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Payment is already recorded, so this order can only be retried.</Typography>}
    {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
  </Paper>;
}
