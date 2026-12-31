import { useState } from "react";
import { usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { key, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import { DataTable, Status, Heading } from "../shared";

type Count = {
  id: number;
  variant_id: number;
  actor_id: number;
  branch_name: string;
  name: string;
  sku: string;
  system_quantity: string;
  counted_quantity: string;
  reason: string;
  status: string;
};

export function StockCounts({ branch }: { branch: number }) {
  const { user, catalogue, notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [variant, setVariant] = useState(""),
    [counted, setCounted] = useState("0"),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  const query = usePagedList<Count>({queryKey:["counts",branch],url:branch?`/stock-counts?branch_id=${branch}`:"/stock-counts"});
  async function submit() {
    if (!branch) {
      notify("Select a specific branch before submitting a stock count.");
      return;
    }
    setBusy(true);
    try {
      await post(
        "/stock-counts",
        {
          branch_id: branch,
          variant_id: Number(variant),
          counted_quantity: counted,
          reason,
        },
        key(),
      );
      setOpen(false);
      setReason("");
      await qc.invalidateQueries();
      notify("Count submitted for another manager to approve.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function action(c: Count, type: string) {
    try {
      await post(`/stock-counts/${c.id}/${type}`, {}, key());
      await qc.invalidateQueries();
      notify("Count " + type + "d.");
    } catch (err) {
      notify((err as Error).message);
    }
  }
  return (
    <>
      <Heading
        title="Stock counts & approval"
        subtitle="Count physical on-hand stock, including damaged goods. A different manager approves the variance."
        action={
          <Button variant="contained" onClick={() => setOpen(true)}>
            Submit count
          </Button>
        }
      />
      <Alert severity="info" sx={{ mb: 3 }}>
        Count during a controlled window. If stock moves before approval, reject
        the stale count and count again.
      </Alert>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Count", value: (c) => `COUNT-${c.id}` },
          { label: "SKU / option", value: (c) => `${c.sku} · ${c.name}` },
          {
            label: "System on-hand",
            value: (c) => quantity(c.system_quantity),
          },
          { label: "Counted", value: (c) => quantity(c.counted_quantity) },
          {
            label: "Variance",
            value: (c) =>
              quantity(Number(c.counted_quantity) - Number(c.system_quantity)),
          },
          { label: "Reason", value: (c) => c.reason },
          { label: "Status", value: (c) => <Status value={c.status} /> },
          {
            label: "Action",
            value: (c) =>
              c.status === "pending" &&
              ["admin", "manager"].includes(user!.role) ? (
                <>
                  <Button
                    disabled={c.actor_id === user?.id}
                    onClick={() => void action(c, "approve")}
                  >
                    Approve
                  </Button>
                  <Button
                    color="error"
                    onClick={() => void action(c, "reject")}
                  >
                    Reject
                  </Button>
                </>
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
        <DialogTitle>Submit physical stock count</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              label="Product variant"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
            >
              {catalogue.flatMap((p) =>
                p.variants.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    {p.name} · {v.label}
                  </MenuItem>
                )),
              )}
            </TextField>
            <TextField
              type="number"
              label="Counted on-hand quantity"
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
              inputProps={{ min: 0, step: 0.001 }}
            />
            <TextField
              label="Count reason / notes"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy || !variant || Number(counted) < 0 || reason.length < 3
            }
            onClick={() => void submit()}
          >
            Submit for approval
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
