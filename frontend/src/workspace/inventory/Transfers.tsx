import { useState } from "react";
import { usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";
import { useQueryClient } from "@tanstack/react-query";
import { key, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Branch } from "../../lib/types";
import { DataTable, Status, Heading } from "../shared";

type Transfer = {
  id: number;
  source_id: number;
  target_id: number;
  source: string;
  target: string;
  name: string;
  quantity: string;
  received: string;
  status: string;
};

export function Transfers({
  branch,
  branches,
}: {
  branch: number;
  branches: Branch[];
}) {
  const { user, catalogue, notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [target, setTarget] = useState(""),
    [variant, setVariant] = useState(""),
    [qty, setQty] = useState("1"),
    [busy, setBusy] = useState(false),
    [receiving, setReceiving] = useState<Transfer | null>(null),
    [receivedQty, setReceivedQty] = useState("1");
  const query = usePagedList<Transfer>({queryKey:["transfers",branch],url:branch?`/transfers?branch_id=${branch}`:"/transfers"});
  const options = catalogue.flatMap((p) =>
    p.variants.map((v) => ({ id: v.id, name: p.name + " · " + v.label })),
  );
  async function dispatch() {
    if (!branch) {
      notify("Select a specific branch before dispatching stock.");
      return;
    }
    setBusy(true);
    try {
      await post(
        "/transfers",
        {
          source_id: branch,
          target_id: Number(target),
          variant_id: Number(variant),
          quantity: qty,
        },
        key(),
      );
      setOpen(false);
      await qc.invalidateQueries();
      notify("Stock dispatched and marked in transit.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function receive() {
    if (!receiving) return;
    setBusy(true);
    try {
      await post(
        `/transfers/${receiving.id}/receive`,
        { quantity: receivedQty },
        key(),
      );
      setReceiving(null);
      await qc.invalidateQueries();
      notify("Received quantity added to destination stock.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Stock transfers"
        subtitle="Dispatch from the working branch. Receive at the destination; stock stays in transit until then."
        action={
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={() => setOpen(true)}
          >
            Dispatch transfer
          </Button>
        }
      />
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Transfer", value: (t) => `TR-${t.id}` },
          { label: "Route", value: (t) => `${t.source} → ${t.target}` },
          { label: "Product", value: (t) => t.name },
          { label: "Sent", value: (t) => quantity(t.quantity) },
          { label: "Received", value: (t) => quantity(t.received) },
          { label: "Status", value: (t) => <Status value={t.status} /> },
          {
            label: "Action",
            value: (t) =>
              t.status !== "received" &&
              (user?.role === "admin" || t.target_id === user?.branch_id) ? (
                <Button
                  onClick={() => {
                    setReceiving(t);
                    setReceivedQty(
                      String(Number(t.quantity) - Number(t.received)),
                    );
                  }}
                >
                  Receive
                </Button>
              ) : null,
          },
        ]}
      />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Dispatch stock</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Source"
              value={branches.find((b) => b.id === branch)?.name || ""}
              disabled
            />
            <TextField
              select
              label="Destination"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              {branches
                .filter((b) => b.id !== branch)
                .map((b) => (
                  <MenuItem key={b.id} value={b.id}>
                    {b.name}
                  </MenuItem>
                ))}
            </TextField>
            <TextField
              select
              label="Product variant"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
            >
              {options.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  {v.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="number"
              label="Quantity"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              inputProps={{ min: 0.001, step: 0.001 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={busy || !target || !variant || Number(qty) <= 0}
            onClick={() => void dispatch()}
            variant="contained"
          >
            Dispatch
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!receiving} onClose={() => setReceiving(null)}>
        <DialogTitle>Receive transfer TR-{receiving?.id}</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            Enter the quantity physically received. Partial receipts keep the
            rest in transit.
          </Typography>
          <TextField
            label="Received quantity"
            type="number"
            value={receivedQty}
            onChange={(e) => setReceivedQty(e.target.value)}
            inputProps={{ min: 0.001, step: 0.001 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReceiving(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy || Number(receivedQty) <= 0}
            onClick={() => void receive()}
          >
            Confirm receipt
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
