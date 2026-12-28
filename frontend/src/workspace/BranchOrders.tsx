import { useState } from "react";
import { usePagedList } from "../pagination";
import { Alert, Badge, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity, date } from "../api";
import { useApp } from "../context";
import type { Order, User } from "../types";
import { useConfirmDialog } from "../ConfirmDialog";
import OrderPaymentPanel from "../OrderPayment";
import UndeliveredActions from "../UndeliveredActions";
import { DataTable, Status, Heading } from "./shared";

export function BranchOrders({ branch }: { branch: number }) {
  const defaultRejectionReason =
    "We are unable to fulfil this order because the requested items are currently unavailable or due to an operational issue. Please contact the branch for assistance.";
  const { notify, user } = useApp(),
    qc = useQueryClient();
  const [filter, setFilter] = useState("active"),
    [selected, setSelected] = useState<Order | null>(null),
    [code, setCode] = useState(""),
    [deliveryCharge, setDeliveryCharge] = useState(""),
    [deliveryDays, setDeliveryDays] = useState(""),
    [rejectionReason, setRejectionReason] = useState(""),
    [rejectOpen, setRejectOpen] = useState(false),
    [deliveryUser, setDeliveryUser] = useState(""),
    [busy, setBusy] = useState(false);
  const confirmation = useConfirmDialog();
  const query = usePagedList<Order>({
    queryKey: ["staff-orders", branch,filter],
    url:`/orders?${branch?`branch_id=${branch}&`:""}status=${filter}`,
    refetchInterval: 15000,
  });
  const current = query.data?.find((o) => o.id === selected?.id) || selected;
  const deliveryStaff = useQuery({
    queryKey: ["delivery-staff", current?.branch_id],
    queryFn: () => api<User[]>(`/delivery/staff?branch_id=${current!.branch_id}`),
    enabled: !!current && current.method === "delivery" && current.status === "ready",
  });
  async function action(action: string) {
    if (!current) return;
    if (action === "reject") {
      if (!rejectionReason.trim())
        setRejectionReason(defaultRejectionReason);
      setRejectOpen(true);
      return;
    }
    if (
      action === "approve_coverage" &&
      !(await confirmation.ask(
        `Approve delivery with a ${money(deliveryCharge)} charge and an estimate of ${deliveryDays} day(s)?`,
        { title: "Approve delivery", confirmLabel: "Approve" },
      ))
    )
      return;
    setBusy(true);
    try {
      await post(
        `/orders/${current.id}/transition`,
        {
          action,
          ...(action === "collect" ? { pickup_code: code } : {}),
          ...(action === "approve_coverage"
            ? {
                delivery_charge: deliveryCharge,
                estimated_delivery_days: Number(deliveryDays),
              }
            : {}),
        },
        key(),
      );
      await qc.invalidateQueries();
      notify("Order updated");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function rejectOrder() {
    if (!current || rejectionReason.trim().length < 3) return;
    setBusy(true);
    try {
      await post(
        `/orders/${current.id}/transition`,
        { action: "reject", note: rejectionReason.trim() },
        key(),
      );
      setRejectOpen(false);
      setSelected(null);
      await qc.invalidateQueries();
      notify("Order rejected and the customer can see the reason.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function assignDelivery() {
    if (!current || !deliveryUser) return;
    setBusy(true);
    try {
      await post(`/orders/${current.id}/assign-delivery`, {
        delivery_user_id: Number(deliveryUser),
      });
      await qc.invalidateQueries();
      notify("Delivery person assigned.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pendingApprovals = query.counts?.approval_pending || 0;
  const rejectionReasonFor = (order: Order) =>
    (order.display_status || order.status) === "rejected"
      ? [...order.events].reverse().find((event) => event.note?.trim())?.note ||
        "No rejection reason was recorded."
      : "—";
  const rows = query.data;
  const statusCount = (status: string) => query.counts?.[status] || 0;
  const statusBadgeColor: Record<string, string> = {
    active: "#20744a",
    approval_pending: "#d97706",
    placed: "#2563eb",
    confirmed: "#0f766e",
    preparing: "#7c3aed",
    ready: "#0891b2",
    dispatched: "#4f46e5",
    completed: "#15803d",
    rejected: "#dc2626",
    cancelled: "#64748b",
    all: "#24372e",
  };
  return (
    <>
      <Heading
        title="Online orders"
        subtitle="A shared queue from placement to handover."
      />
      {pendingApprovals > 0 && (
        <Alert
          severity="warning"
          variant="filled"
          sx={{ mb: 2, alignItems: "center" }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => setFilter("approval_pending")}
            >
              Review now
            </Button>
          }
        >
          <strong>
            {pendingApprovals} order
            {pendingApprovals === 1 ? "" : "s"} outside the coverage area
          </strong>
          <br />
          Manager approval, delivery charge, and estimated delivery days are
          required.
        </Alert>
      )}
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ mb: 2, pt: 1, pr: 1, overflowX: "auto", overflowY: "hidden" }}
      >
        {[
          "active",
          "approval_pending",
          "placed",
          "confirmed",
          "preparing",
          "ready",
          "dispatched",
          "completed",
          "rejected",
          "cancelled",
          "all",
        ].map((f) => (
          <Badge
            key={f}
            badgeContent={statusCount(f)}
            showZero
            overlap="rectangular"
            sx={{
              flexShrink: 0,
              "& .MuiBadge-badge": {
                bgcolor: statusBadgeColor[f],
                color: "#fff",
                fontWeight: 800,
                fontSize: 11,
                minWidth: 21,
                height: 21,
                px: 0.65,
                border: "2px solid #fff",
                boxShadow: "0 2px 6px rgba(20,45,32,.22)",
                top: 2,
                right: 3,
              },
            }}
          >
            <Chip
              label={f.replaceAll("_", " ")}
              color={filter === f ? "primary" : "default"}
              onClick={() => setFilter(f)}
              sx={{ pr: 0.5 }}
            />
          </Badge>
        ))}
      </Stack>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={rows}
        columns={[
          { label: "Order", value: (o) => <strong>{o.number}</strong> },
          ...(branch === 0
            ? [{ label: "Branch", value: (o: Order) => o.branch_name }]
            : []),
          { label: "Customer", value: (o) => o.customer_name },
          { label: "Method", value: (o) => o.method },
          { label: "Total", value: (o) => money(o.total) },
          {
            label: "Payment",
            value: (o) => <Status value={o.payment_status} />,
          },
          {
            label: "Status",
            value: (o) => <Status value={o.display_status || o.status} />,
          },
          {
            label: "Rejection reason",
            value: (o) => (
              <Typography
                variant="body2"
                color={
                  (o.display_status || o.status) === "rejected"
                    ? "error.main"
                    : "text.secondary"
                }
                sx={{ maxWidth: 280 }}
              >
                {rejectionReasonFor(o)}
              </Typography>
            ),
          },
          {
            label: "Action",
            value: (o) => (
              <Button
                onClick={() => {
                  setSelected(o);
                  setCode("");
                  setDeliveryCharge("");
                  setDeliveryDays("");
                  setRejectionReason("");
                  setDeliveryUser(String(o.assigned_delivery_user_id || ""));
                }}
              >
                Open order
              </Button>
            ),
          },
        ]}
      />
      <Dialog
        open={rejectOpen}
        onClose={() => !busy && setRejectOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Reject order</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            The order will be rejected, its reserved stock released, and your
            reason will be shown to the customer.
          </Alert>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            label="Rejection reason"
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            error={
              rejectionReason.length > 0 && rejectionReason.trim().length < 3
            }
            helperText="Required · 3–500 characters"
            inputProps={{ maxLength: 500 }}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setRejectOpen(false)}>
            Back
          </Button>
          <Button
            disabled={busy || rejectionReason.trim().length < 3}
            color="error"
            variant="contained"
            onClick={() => void rejectOrder()}
          >
            {busy ? "Rejecting…" : "Reject order"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!current}
        onClose={() => setSelected(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{current?.number}</DialogTitle>
        <DialogContent>
          {current && (
            <Stack spacing={2}>
              <Typography>
                {current.customer_name} · {current.phone}
              </Typography>
              <Typography variant="body2">
                {current.method === "delivery"
                  ? current.address
                  : current.branch_address}
              </Typography>
              <Status value={current.display_status || current.status} />
              {(current.display_status || current.status) === "rejected" && (
                <Alert severity="error">
                  <strong>Rejection reason:</strong>{" "}
                  {rejectionReasonFor(current)}
                </Alert>
              )}
              {current.status === "approval_pending" && (
                <>
                  <Alert severity="warning">
                    This address is {current.delivery_distance_km} km from the
                    branch and is outside its normal coverage. A manager must
                    decide before{" "}
                    {current.approval_expires_at
                      ? date(current.approval_expires_at)
                      : "the 24-hour deadline"}
                    .
                  </Alert>
                  {["admin", "manager"].includes(user!.role) && (
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                      <TextField
                        fullWidth
                        type="number"
                        label="Delivery charge"
                        value={deliveryCharge}
                        onChange={(e) => setDeliveryCharge(e.target.value)}
                        inputProps={{ min: 0, max: 100000, step: 0.01 }}
                      />
                      <TextField
                        fullWidth
                        type="number"
                        label="Estimated delivery (days)"
                        value={deliveryDays}
                        onChange={(e) => setDeliveryDays(e.target.value)}
                        inputProps={{ min: 1, max: 60, step: 1 }}
                      />
                    </Stack>
                  )}
                </>
              )}
              {current.coverage_approved_at && (
                <Alert severity="success">
                  Outside-coverage delivery approved · Charge{" "}
                  {money(current.delivery_fee)} · Estimated{" "}
                  {current.estimated_delivery_days} day(s).
                </Alert>
              )}
              {current.items.map((i) => (
                <div className="total-line" key={i.id}>
                  <span>
                    {i.name} × {quantity(i.quantity)} {i.unit}
                  </span>
                  <strong>{money(i.line_total)}</strong>
                </div>
              ))}
              <Divider />
              <div className="total-line">
                <span>Total including delivery</span>
                <strong>{money(current.total)}</strong>
              </div>
              {Number(current.discount||0)>0&&<Alert severity="success">{current.offer_name||'Offer discount'}: -{money(current.discount||0)}</Alert>}
              <OrderPaymentPanel key={current.id} order={current} />
              {current.expires_at && current.status === "placed" && (
                <Alert severity="warning">
                  Confirm before {date(current.expires_at)} to retain the
                  reservation.
                </Alert>
              )}
              {current.method === "pickup" && current.status === "ready" && (
                <TextField
                  label="Customer pickup code"
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  inputProps={{ inputMode: "numeric", maxLength: 6 }}
                  error={code.length > 0 && code.length !== 6}
                  helperText="Enter the customer's six-digit pickup code."
                />
              )}
              {current.method === "delivery" && current.status === "ready" && (
                <TextField
                  select
                  label="Assign delivery person"
                  value={deliveryUser}
                  onChange={(e) => setDeliveryUser(e.target.value)}
                  helperText={deliveryStaff.data?.length ? "The assigned order will appear in the delivery app." : "Create an active delivery staff account for this branch first."}
                >
                  {(deliveryStaff.data || []).map((driver) => (
                    <MenuItem value={driver.id} key={driver.id}>{driver.name}</MenuItem>
                  ))}
                </TextField>
              )}
              <UndeliveredActions key={`undelivered-${current.id}`} order={current} onDone={() => setSelected(null)} />
              <Typography variant="subtitle2">Order history</Typography>
              {current.events.map((e) => (
                <Typography key={e.id} variant="body2" color="text.secondary">
                  {date(e.created_at)} · {e.status} {e.note && `— ${e.note}`}
                </Typography>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
          <Button onClick={() => setSelected(null)}>Close</Button>
          {current && (
            <>
              {current.status === "approval_pending" &&
                ["admin", "manager"].includes(user!.role) && (
                  <>
                    <Button
                      disabled={busy}
                      color="error"
                      onClick={() => void action("reject")}
                    >
                      Reject delivery
                    </Button>
                    <Button
                      disabled={
                        busy ||
                        deliveryCharge === "" ||
                        Number(deliveryCharge) < 0 ||
                        !Number.isInteger(Number(deliveryDays)) ||
                        Number(deliveryDays) < 1 ||
                        Number(deliveryDays) > 60
                      }
                      variant="contained"
                      onClick={() => void action("approve_coverage")}
                    >
                      Approve delivery
                    </Button>
                  </>
                )}
              {current.status === "placed" && (
                <Button
                  disabled={busy}
                  variant="contained"
                  onClick={() => void action("confirm")}
                >
                  Confirm order
                </Button>
              )}
              {current.status === "confirmed" && (
                <Button
                  disabled={busy}
                  variant="contained"
                  onClick={() => void action("prepare")}
                >
                  Start preparing
                </Button>
              )}
              {current.status === "preparing" && (
                <Button
                  disabled={busy}
                  variant="contained"
                  onClick={() => void action("ready")}
                >
                  Mark ready
                </Button>
              )}
              {current.status === "ready" && current.method === "delivery" && (
                <Button disabled={busy || !deliveryUser} variant="contained" onClick={() => void assignDelivery()}>
                  {current.assigned_delivery_user_id ? "Update assignment" : "Assign delivery"}
                </Button>
              )}
              {current.status === "ready" && current.method === "pickup" && (
                <Button
                  disabled={
                    busy ||
                    !/^[0-9]{6}$/.test(code) ||
                    current.payment_status !== "paid"
                  }
                  variant="contained"
                  onClick={() => void action("collect")}
                >
                  Verify & hand over
                </Button>
              )}
              {current.status === "dispatched" && (
                <Button
                  disabled={busy || current.payment_status !== "paid"}
                  variant="contained"
                  onClick={() => void action("deliver")}
                >
                  Confirm delivered
                </Button>
              )}
              {["placed", "confirmed", "preparing", "ready"].includes(
                current.status,
              ) &&
                current.payment_status === "unpaid" && (
                  <Button
                    disabled={busy}
                    color="error"
                    onClick={() => void action("reject")}
                  >
                    Reject order
                  </Button>
                )}
            </>
          )}
        </DialogActions>
      </Dialog>
      {confirmation.confirmationDialog}
    </>
  );
}
