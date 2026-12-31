import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import InventoryBulkImport from "./InventoryBulkImport";
import { usePagedList } from "../../components/pagination";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { key, post, quantity, date } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Stock } from "../../lib/types";
import { DataTable, Heading } from "../shared";

export function Inventory({ branch }: { branch: number }) {
  const { user, notify } = useApp(),
    qc = useQueryClient();
  // The dashboard links here with ?low=1 to show only items that need restocking.
  const [params] = useSearchParams();
  const [search, setSearch] = useState(""),
    [low, setLow] = useState(params.get("low") === "1"),
    [threshold, setThreshold] = useState(""),
    [comparison, setComparison] = useState<"lt" | "gt">("lt"),
    [selected, setSelected] = useState<Stock | null>(null),
    [kind, setKind] = useState("receive"),
    [qty, setQty] = useState("1"),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [history, setHistory] = useState(false);
  const thresholdQuery =
    threshold === ""
      ? ""
      : `&threshold=${encodeURIComponent(threshold)}&comparison=${comparison}`;
  const query = usePagedList<Stock>({
    queryKey: ["inventory", branch, threshold, comparison,search,low],
    url:`/inventory?${branch?`branch_id=${branch}&`:""}search=${encodeURIComponent(search)}&low=${low}${thresholdQuery}`,
    enabled: threshold === "" || Number(threshold) >= 0,
  });
  const ledger = usePagedList<{id:number;branch_name:string;name:string;delta:string;kind:string;reference:string;reason:string;created_at:string}>({
    queryKey: ["movements", branch],
    url:branch ? `/movements?branch_id=${branch}` : "/movements",
    enabled: history,
  });
  const rows = query.data || [];
  async function save() {
    if (!selected) return;
    setBusy(true);
    try {
      await post(
        "/inventory/change",
        {
          branch_id: selected.branch_id,
          variant_id: selected.variant_id,
          quantity: qty,
          kind,
          reason,
        },
        key(),
      );
      setSelected(null);
      setReason("");
      await qc.invalidateQueries();
      notify("Stock updated with a movement record.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Branch inventory"
        subtitle="Available = on-hand − reserved − damaged. Quantities use the variant's selling unit."
        action={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {(user?.role==='admin'||user?.role==='manager')&&<InventoryBulkImport key={branch} branch={branch}/>}
          <Button variant="outlined" onClick={() => setHistory(!history)}>
            {history ? "Show stock" : "Movement history"}
          </Button>
          </Stack>
        }
      />
      {history ? (
        <>
          {ledger.isError && (
            <Alert severity="error">{ledger.error.message}</Alert>
          )}
          <DataTable
            rows={ledger.data || []}
            columns={[
              { label: "Time", value: (m) => date(m.created_at) },
              ...(branch === 0
                ? [
                    {
                      label: "Branch",
                      value: (m: { branch_name: string }) => m.branch_name,
                    },
                  ]
                : []),
              { label: "Product", value: (m) => m.name },
              { label: "Event", value: (m) => m.kind },
              { label: "Change", value: (m) => quantity(m.delta) },
              { label: "Reference", value: (m) => m.reference },
              { label: "Reason", value: (m) => m.reason },
            ]}
          />
        </>
      ) : (
        <>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            gap={2}
            sx={{ mb: 2, alignItems: { sm: "center" } }}
          >
            <TextField
              label="Search name or SKU"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <TextField
              select
              label="Available stock"
              value={comparison}
              onChange={(e) => setComparison(e.target.value as "lt" | "gt")}
              sx={{ minWidth: 170 }}
            >
              <MenuItem value="lt">Lower than</MenuItem>
              <MenuItem value="gt">Greater than</MenuItem>
            </TextField>
            <TextField
              type="number"
              label="Threshold value"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              error={threshold !== "" && Number(threshold) < 0}
              helperText={
                threshold === ""
                  ? "No threshold filter"
                  : Number(threshold) < 0
                    ? "Enter zero or greater"
                    : "Backend-filtered"
              }
              inputProps={{ min: 0, step: 0.001 }}
              sx={{ width: { xs: "100%", sm: 180 } }}
            />
            {threshold !== "" && (
              <Button color="inherit" onClick={() => setThreshold("")}>
                Clear threshold
              </Button>
            )}
            <Chip
              label="Low stock only"
              color={low ? "primary" : "default"}
              onClick={() => setLow(!low)}
            />
          </Stack>
          {query.isError && (
            <Alert severity="error">{query.error.message}</Alert>
          )}
          <DataTable
            rows={rows}
            columns={[
              ...(branch === 0
                ? [{ label: "Branch", value: (s: Stock) => s.branch_name }]
                : []),
              {
                label: "Product / variant",
                value: (s) => (
                  <>
                    <strong>{s.name}</strong>
                    <Typography variant="caption" display="block">
                      {s.label} · {s.sku}
                    </Typography>
                  </>
                ),
              },
              {
                label: "On-hand",
                value: (s) => `${quantity(s.on_hand)} ${s.unit}`,
              },
              { label: "Reserved", value: (s) => quantity(s.reserved) },
              { label: "Damaged", value: (s) => quantity(s.damaged) },
              {
                label: "Available",
                value: (s) => (
                  <Chip
                    label={quantity(s.available)}
                    color={s.low ? "warning" : "default"}
                    size="small"
                  />
                ),
              },
              {
                label: "Action",
                value: (s) =>
                  user?.role === "cashier" ? (
                    "View only"
                  ) : (
                    <Button
                      onClick={() => {
                        setSelected(s);
                        setKind("receive");
                        setQty("1");
                      }}
                    >
                      Update stock
                    </Button>
                  ),
              },
            ]}
          />
        </>
      )}
      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{selected?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              label="Operation"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <MenuItem value="receive">Receive goods</MenuItem>
              <MenuItem value="damage">Mark damaged / unsellable</MenuItem>
              {["admin", "manager"].includes(user!.role) && (
                <MenuItem value="adjust_up">Adjustment · increase</MenuItem>
              )}
              {["admin", "manager"].includes(user!.role) && (
                <MenuItem value="adjust_down">Adjustment · decrease</MenuItem>
              )}
            </TextField>
            <TextField
              type="number"
              label={`Quantity (${selected?.unit})`}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              inputProps={{ min: 0.001, step: 0.001 }}
            />
            <TextField
              label="Reason or supplier reference"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              multiline
              minRows={2}
            />
            <Typography variant="caption" color="text.secondary">
              Enter a change quantity. A positive adjustment of 3 adds 3; it
              does not set the total to 3.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy || Number(qty) <= 0 || reason.trim().length < 3}
            onClick={() => void save()}
          >
            Save movement
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
