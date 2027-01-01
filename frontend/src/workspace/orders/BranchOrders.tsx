import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageControls, usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity, date } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order, User } from "../../lib/types";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import OrderPaymentPanel from "../../components/OrderPayment";
import { OrderVehicle, VehicleDialog } from "./VehicleDialog";
import UndeliveredActions from "./UndeliveredActions";
import { Status } from "../shared";
import Add from "@mui/icons-material/Add";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import NotificationsActiveOutlined from "@mui/icons-material/NotificationsActiveOutlined";
import NotificationsOffOutlined from "@mui/icons-material/NotificationsOffOutlined";
import PhoneOutlined from "@mui/icons-material/PhoneOutlined";
import PlaceOutlined from "@mui/icons-material/PlaceOutlined";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import TimerOutlined from "@mui/icons-material/TimerOutlined";
import { ago, openLabel, quickStep, stepIndex, stepName, STEPS, stepsFor, timeLeft } from "../../lib/orderFlow";
import { CountUp } from "../../components/CountUp";
import { DriverDialog } from "../deliveries/DriverDialog";
import { OnlineShop } from "./OnlineShop";
import { chime, setSound, useSound } from "./OrderAlerts";
import { OrderHistory, OrderSteps, stepIcons, TripButtons } from "./OrderSteps";

/** Parcels riding a packing belt. Decoration only. */
function Belt() {
  return (
    <svg className="order-belt" viewBox="0 0 420 170" aria-hidden="true">
      <g className="belt-boxes">{[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i} transform={`translate(${i * 110 - 130} 118)`}>
          {i % 3 === 1
            ? <><path d="M-22 0L-27 -46H27L22 0Z" fill="#fef3c7" /><path d="M-13 -46Q-13 -66 0 -66Q13 -66 13 -46" fill="none" stroke="#fde68a" strokeWidth="5" /><path d="M0 -34q-15 9 0 25q15 -16 0 -25z" fill="#16a34a" /></>
            : <><path d="M-30 0V-48H30V0Z" fill={i % 3 ? "#f59e0b" : "#d99a4e"} /><path d="M-7 -48H7V0H-7Z" fill="#fff" opacity=".45" /><path d="M12 -20h12v12h-12z" fill="#fff" opacity=".8" /></>}
        </g>))}</g>
      <path d="M0 118H420V132H0Z" fill="#0b3b20" /><path className="belt-line" d="M-40 125H460" stroke="#4ade80" strokeWidth="3" strokeDasharray="16 14" />
      {[30, 110, 190, 270, 350, 410].map((x) => <circle key={x} cx={x} cy="142" r="8" fill="#0b3b20" />)}
      <path d="M176 118V26Q176 14 188 14H252Q264 14 264 26V118H248V44H192V118Z" fill="#fff" /><circle className="belt-lamp" cx="220" cy="29" r="7" fill="#facc15" /><path className="belt-beam" d="M194 46H246L250 118H190Z" fill="#fde047" opacity=".3" />
    </svg>
  );
}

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
    [busy, setBusy] = useState(false),
    [moving, setMoving] = useState(0),
    [adding, setAdding] = useState(false),
    [accepting, setAccepting] = useState<Order | null>(null);
  const sound = useSound();
  const [params, setParams] = useSearchParams();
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
  function open(o: Order) {
    setSelected(o);
    setCode("");
    setDeliveryCharge("");
    setDeliveryDays("");
    setRejectionReason("");
    setDeliveryUser(String(o.assigned_delivery_user_id || ""));
  }
  // "Open" on a new-order message leads here.
  const wanted = Number(params.get("open")) || 0;
  useEffect(() => {
    if (!wanted) return;
    api<Order>(`/orders/${wanted}`).then(open).catch((e: Error) => notify(e.message));
    setParams({}, { replace: true });
  }, [wanted]);
  /** The next step straight from the card. */
  async function quick(o: Order) {
    const step = quickStep(o.status);
    if (!step) { open(o); return; }
    if (step.action === "confirm" && o.method === "delivery") { setAccepting(o); return; }
    setMoving(o.id);
    try {
      await post(`/orders/${o.id}/transition`, { action: step.action }, key());
      await qc.invalidateQueries();
      notify(`${o.number}: ${stepName(STEPS[STEPS.findIndex((s) => s.status === o.status) + 1].status)}`);
    } catch (err) { notify((err as Error).message); } finally { setMoving(0); }
  }
  async function action(action: string) {
    if (!current) return;
    if (action === "confirm" && current.method === "delivery") { setAccepting(current); return; }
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
      notify("Order updated.");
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
  const waiting = statusCount("placed") + pendingApprovals;
  const filters = [...(pendingApprovals || filter === "approval_pending" ? ["approval_pending"] : []), "active", "rejected", "cancelled", "all"];
  return (
    <>
      <header className="orders-hero">
        <div>
          <h1>Online orders</h1>
          <strong className="orders-now">{waiting ? <><CountUp value={waiting} /> waiting for you</> : "All caught up"}</strong>
          <p>{statusCount("confirmed") + statusCount("preparing")} to pack · {statusCount("ready")} ready · {statusCount("dispatched")} on the way</p>
          <Button className="orders-sound" aria-pressed={sound} startIcon={sound ? <NotificationsActiveOutlined /> : <NotificationsOffOutlined />} onClick={() => { setSound(!sound); if (!sound) chime(); }}>{sound ? "Bell rings for new orders" : "Bell is off"}</Button>
        </div>
        <Belt />
      </header>
      <OnlineShop branch={branch} />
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
      <nav className="order-line" aria-label="Orders by step">
        {STEPS.map((step) => (
          <button type="button" key={step.status} aria-pressed={filter === step.status} onClick={() => setFilter(filter === step.status ? "active" : step.status)}>
            <span>{stepIcons[step.status]}{statusCount(step.status) > 0 && <b key={statusCount(step.status)}>{statusCount(step.status)}</b>}</span>
            <strong>{step.name}</strong><small>{step.hint}</small>
          </button>
        ))}
      </nav>
      <div className="order-filters" role="group" aria-label="Other lists">
        {filters.map((f) => <button type="button" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{stepName(f)} <b>{statusCount(f)}</b></button>)}
      </div>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      {rows.length ? <div className="order-cards" aria-busy={query.isPlaceholderData}>
        {rows.map((o) => {
          const shown = o.display_status || o.status, at = stepIndex(o), steps = stepsFor(o), quickly = quickStep(o.status), left = o.status === "placed" ? timeLeft(o.expires_at) : o.status === "approval_pending" ? timeLeft(o.approval_expires_at) : null;
          const last = o.events[o.events.length - 1], trouble = o.status === "dispatched" && last?.status === "delivery_failed" ? last.note : shown === "rejected" ? rejectionReasonFor(o) : "", closed = ["completed", "rejected", "cancelled"].includes(shown);
          return (
            <article key={o.id} className={`order-card ${shown}`}>
              <header><strong>{o.number}</strong><small>{ago(o.created_at)}{branch === 0 && ` · ${o.branch_name}`}</small><em>{o.method === "delivery" ? <DeliveryDiningOutlined /> : <ShoppingBagOutlined />}{o.method === "delivery" ? "Delivery" : "Pickup"}</em></header>
              <div className="order-who"><span aria-hidden="true">{o.customer_name.trim().charAt(0) || "?"}</span><div><b>{o.customer_name}</b><a href={`tel:${o.phone}`}><PhoneOutlined />{o.phone}</a>{o.method === "delivery" && o.address && <p><PlaceOutlined />{o.address}</p>}</div></div>
              <ul>{o.items.slice(0, 3).map((i) => <li key={i.id}><span>{i.name}</span><b>{quantity(i.quantity)} {i.unit}</b></li>)}{o.items.length > 3 && <li className="more">and {o.items.length - 3} more</li>}</ul>
              {at >= 0 ? <div className="order-way" role="img" aria-label={`Step ${at + 1} of ${steps.length}: ${steps[at].name}`}>{steps.map((x, i) => <i key={x.status} className={i <= at ? "on" : ""} />)}<small>{steps[at].name}{o.assigned_delivery_name && ["ready", "dispatched"].includes(o.status) && ` · ${o.assigned_delivery_name}`}</small></div> : <Status value={shown} />}
              {trouble && <p className="order-trouble">{trouble}</p>}
              {left && <p className={"order-left" + (left.soon ? " soon" : "")}><TimerOutlined />{left.text} to {o.status === "placed" ? "accept" : "decide"}</p>}
              <footer><div><strong>{money(o.total)}</strong><small className={o.payment_status}>{o.payment_status === "paid" ? "Paid" : o.delivery_fee_pending && !closed ? "plus delivery" : "To be paid"}</small></div>
                {quickly && <Button onClick={() => open(o)}>Details</Button>}
                <Button variant={closed ? "outlined" : "contained"} disabled={moving === o.id} onClick={() => void quick(o)}>{moving === o.id ? "One moment…" : quickly?.label || openLabel(o)}</Button></footer>
            </article>
          );
        })}
      </div> : !query.isPending && !query.isError && <div className="orders-empty"><span><ShoppingBagOutlined /></span><h2>{filter === "active" ? "No orders right now" : `Nothing under “${stepName(filter)}”`}</h2><p>{filter === "active" ? "New online orders appear here by themselves, and the bell rings." : "Choose another step to see its orders."}</p></div>}
      <PageControls pager={query.pager} />
      {accepting && <VehicleDialog key={accepting.id} order={accepting} onClose={() => setAccepting(null)} />}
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
              <OrderSteps order={current} />
              <Typography>
                {current.customer_name} · {current.phone}
              </Typography>
              <Typography variant="body2">
                {current.method === "delivery"
                  ? current.address
                  : current.branch_address}
              </Typography>
              {stepIndex(current) < 0 && <div><Status value={current.display_status || current.status} /></div>}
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
                <span>{current.delivery_fee_pending ? "Total before delivery" : "Total including delivery"}</span>
                <strong>{money(current.total)}</strong>
              </div>
              {Number(current.discount||0)>0&&<Alert severity="success">{current.offer_name||'Offer discount'}: -{money(current.discount||0)}</Alert>}
              <OrderVehicle order={current} />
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
                  label="Delivery person"
                  value={deliveryUser}
                  onChange={(e) => setDeliveryUser(e.target.value)}
                  helperText={deliveryStaff.data?.length ? "The order also appears in their delivery app." : "This branch has no delivery person yet."}
                >
                  {(deliveryStaff.data || []).map((driver) => (
                    <MenuItem value={driver.id} key={driver.id}>{driver.name}</MenuItem>
                  ))}
                </TextField>
              )}
              {current.method === "delivery" && current.status === "ready" && user?.role === "admin" && deliveryStaff.data && <Button sx={{ alignSelf: "flex-start" }} startIcon={<Add />} onClick={() => setAdding(true)}>Add a delivery person</Button>}
              <UndeliveredActions key={`undelivered-${current.id}`} order={current} onDone={() => setSelected(null)} />
              <Typography variant="subtitle2">Order history</Typography>
              <OrderHistory events={current.events} />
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
                  Accept order
                </Button>
              )}
              {current.status === "confirmed" && (
                <Button
                  disabled={busy}
                  variant="contained"
                  onClick={() => void action("prepare")}
                >
                  Start packing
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
                <Button disabled={busy || !deliveryUser || deliveryUser === String(current.assigned_delivery_user_id)} variant={current.assigned_delivery_user_id ? "outlined" : "contained"} onClick={() => void assignDelivery()}>
                  {current.assigned_delivery_user_id ? "Change person" : "Choose this person"}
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
              <TripButtons order={current} />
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
      {adding && current && <DriverDialog branch={current.branch_id} onClose={() => setAdding(false)} onSaved={(id) => setDeliveryUser(String(id))} />}
      {confirmation.confirmationDialog}
    </>
  );
}
