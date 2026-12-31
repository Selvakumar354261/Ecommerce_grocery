import { useState } from "react";
import { usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, date } from "../../lib/api";
import { useApp } from "../../lib/context";
import { DataTable, Status, Heading } from "../shared";


type Shift = {
  id: number;
  actor_id: number;
  cashier: string;
  branch_id: number;
  branch_name: string;
  client_ip: string | null;
  system_info: string | null;
  opening_cash: string;
  counted_cash: string | null;
  expected_cash: string | null;
  current_expected: string;
  till_expenses: string;
  variance: string | null;
  counted_card: string | null;
  expected_card: string | null;
  current_expected_card: string;
  card_variance: string | null;
  counted_upi: string | null;
  expected_upi: string | null;
  current_expected_upi: string;
  upi_variance: string | null;
  opened_at: string;
  closed_at: string | null;
  closure_status: "open" | "pending" | "approved";
  closure_requested_at: string | null;
  shortage_reason: string | null;
  approved_at: string | null;
  approved_by: number | null;
};

export function Shifts({ branch }: { branch: number }) {
  const { user, notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [closing, setClosing] = useState<Shift | null>(null),
    [cash, setCash] = useState("0"),
    [card, setCard] = useState("0"),
    [upi, setUpi] = useState("0"),
    [shortageReason, setShortageReason] = useState(""),
    [busy, setBusy] = useState(false);
  const query = usePagedList<Shift>({queryKey:["shifts",branch],url:branch?`/shifts?branch_id=${branch}`:"/shifts"});
  const myShift=useQuery({queryKey:["shift-open-state",branch],queryFn:()=>api<{open:boolean;id:number|null}>(`/shifts/open-state?branch_id=${branch}`),enabled:branch>0,refetchInterval:5000});
  async function save() {
    setBusy(true);
    try {
      const r = await post<{
        variance?: string;
        card_variance?: string;
        upi_variance?: string;
      }>(
        closing ? `/shifts/${closing.id}/close` : "/shifts/open",
        closing
          ? {
              branch_id: branch,
              cash,
              card,
              upi,
              shortage_reason: shortageReason,
            }
          : { branch_id: branch, cash },
        key(),
      );
      setOpen(false);
      setClosing(null);
      setShortageReason("");
      await qc.invalidateQueries();
      notify(
        r.variance !== undefined
          ? `Closure submitted for approval · Cash ${money(r.variance)} · Card ${money(r.card_variance!)} · UPI ${money(r.upi_variance!)}`
          : "Shift opened. You can now complete POS sales.",
      );
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function approve(s: Shift) {
    setBusy(true);
    try {
      await post(`/shifts/${s.id}/approve-close`, {}, key());
      await qc.invalidateQueries();
      notify("Shift closure approved and finalised.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const reconcile = (
    expected: string,
    counted: string | null,
    variance: string | null,
  ) => (
    <Stack spacing={0.25}>
      <span>Expected: {money(expected)}</span>
      <span>Verified: {counted === null ? "—" : money(counted)}</span>
      {variance !== null && (
        <Typography
          variant="caption"
          color={Number(variance) === 0 ? "success.main" : "error.main"}
        >
          Variance: {money(variance)}
        </Typography>
      )}
    </Stack>
  );
  const canOpenShift = Boolean(user?.workspace_pages.includes("pos"));
  const shortage = Boolean(
    closing &&
      (Number(cash) < Number(closing.current_expected) ||
        Number(card) < Number(closing.current_expected_card) ||
        Number(upi) < Number(closing.current_expected_upi)),
  );
  return (
    <>
      <Heading
        title="Cashier shifts"
        subtitle="Cashiers submit their totals; the branch manager or an admin approves every closure."
        action={
          canOpenShift ? (
            <Button
              variant="contained"
              disabled={myShift.isPending || myShift.isError || myShift.data?.open}
              onClick={() => {
                setClosing(null);
                setCash("0");
                setCard("0");
                setUpi("0");
                setShortageReason("");
                setOpen(true);
              }}
            >
              Open my shift
            </Button>
          ) : undefined
        }
      />
      <Alert severity="info" sx={{ mb: 3 }}>
        Enter verified cash, card, and UPI totals. A shortage requires an
        explanation, and every submitted closure remains pending until the
        branch manager or an admin approves it.
      </Alert>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          {
            label: "Cashier",
            value: (s) => (
              <>
                {s.cashier}
                {branch === 0 && (
                  <Typography variant="caption" display="block">
                    {s.branch_name}
                  </Typography>
                )}
              </>
            ),
          },
          { label: "Opened", value: (s) => date(s.opened_at) },
          {
            label: "Cash",
            value: (s) => (
              <>
                {reconcile(s.expected_cash ?? s.current_expected, s.counted_cash, s.variance)}
                {Number(s.till_expenses) > 0 && <Typography variant="caption">After {money(s.till_expenses)} taken for expenses</Typography>}
              </>
            ),
          },
          {
            label: "Card",
            value: (s) =>
              reconcile(
                s.expected_card ?? s.current_expected_card,
                s.counted_card,
                s.card_variance,
              ),
          },
          {
            label: "UPI",
            value: (s) =>
              reconcile(
                s.expected_upi ?? s.current_expected_upi,
                s.counted_upi,
                s.upi_variance,
              ),
          },
          { label: "Reason", value: (s) => s.shortage_reason || "—" },
          {
            label: "Status",
            value: (s) => (
              <Status
                value={
                  s.closure_status === "pending"
                    ? "approval_pending"
                    : s.closure_status
                }
              />
            ),
          },
          {
            label: "Action",
            value: (s) =>
              s.closure_status === "open" && s.actor_id === user?.id ? (
                <Button
                  onClick={() => {
                    setClosing(s);
                    setCash(s.current_expected);
                    setCard(s.current_expected_card);
                    setUpi(s.current_expected_upi);
                    setShortageReason("");
                    setOpen(true);
                  }}
                >
                  Close shift
                </Button>
              ) : s.closure_status === "pending" && (user?.role === "manager" || user?.role === "admin") ? (
                <Button
                  variant="contained"
                  disabled={busy}
                  onClick={() => void approve(s)}
                >
                  Approve closure
                </Button>
              ) : null,
          },
        ]}
      />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {closing ? "Submit shift closure" : "Open cashier shift"}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {closing ? (
              <>
                <Alert severity="info">
                  Verify every payment total. Submission stops further billing
                  and requires approval by the branch manager or an admin.
                </Alert>
                <TextField
                  type="number"
                  label={`Physical cash · expected ${money(closing.current_expected)}`}
                  value={cash}
                  onChange={(e) => setCash(e.target.value)}
                  inputProps={{ min: 0, step: 0.01 }}
                />
                <TextField
                  type="number"
                  label={`Card total · expected ${money(closing.current_expected_card)}`}
                  value={card}
                  onChange={(e) => setCard(e.target.value)}
                  inputProps={{ min: 0, step: 0.01 }}
                />
                <TextField
                  type="number"
                  label={`UPI total · expected ${money(closing.current_expected_upi)}`}
                  value={upi}
                  onChange={(e) => setUpi(e.target.value)}
                  inputProps={{ min: 0, step: 0.01 }}
                />
                {shortage && (
                  <TextField
                    required
                    label="Shortage reason"
                    value={shortageReason}
                    onChange={(e) => setShortageReason(e.target.value)}
                    multiline
                    minRows={2}
                    helperText="Required because at least one counted total is below the expected amount."
                  />
                )}
              </>
            ) : (
              <TextField
                type="number"
                label="Opening cash float"
                value={cash}
                onChange={(e) => setCash(e.target.value)}
                inputProps={{ min: 0, step: 0.01 }}
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              Number(cash) < 0 ||
              Number(card) < 0 ||
              Number(upi) < 0 ||
              (shortage && shortageReason.trim().length < 3)
            }
            onClick={() => void save()}
          >
            {closing ? "Submit for approval" : "Open shift"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
