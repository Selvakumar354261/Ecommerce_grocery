import { useState } from "react";
import { Button } from "@mui/material";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import FiberNewOutlined from "@mui/icons-material/FiberNewOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import ThumbUpAltOutlined from "@mui/icons-material/ThumbUpAltOutlined";
import { useQueryClient } from "@tanstack/react-query";
import { date, key, post } from "../../lib/api";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { useApp } from "../../lib/context";
import { eventName, stepIndex, stepsFor } from "../../lib/orderFlow";
import type { Order } from "../../lib/types";
import "./orders.css";

export const stepIcons: Record<string, React.ReactNode> = {
  placed: <FiberNewOutlined />, confirmed: <ThumbUpAltOutlined />, preparing: <Inventory2Outlined />, ready: <ShoppingBagOutlined />, dispatched: <DeliveryDiningOutlined />, completed: <CheckCircleOutlined />,
};

/** The whole path of one order, filled up to where it is now. */
export function OrderSteps({ order }: { order: Pick<Order, "status" | "display_status" | "method"> }) {
  const steps = stepsFor(order), now = stepIndex(order);
  if (now < 0) return null;
  return (
    <ol className="order-steps" style={{ "--done": now / (steps.length - 1), "--count": steps.length } as React.CSSProperties}>
      {steps.map((s, i) => <li key={s.status} className={i < now || s.status === "completed" && i === now ? "done" : i === now ? "now" : ""} aria-current={i === now ? "step" : undefined}><span>{stepIcons[s.status]}</span>{s.name}</li>)}
    </ol>
  );
}

export function OrderHistory({ events }: { events: { id: number; status: string; note: string; created_at: string; actor_name?: string }[] }) {
  return (
    <ol className="order-history">
      {events.map((e) => <li key={e.id} className={["delivery_failed", "rejected", "cancelled"].includes(e.status) ? "bad" : ""}><strong>{eventName(e.status)}</strong><small>{date(e.created_at)}{e.actor_name && ` · ${e.actor_name}`}</small>{e.note?.trim() && <p>{e.note}</p>}</li>)}
    </ol>
  );
}

/** Sending out and finishing a delivery from the shop, for delivery people who do not use the phone app. */
export function TripButtons({ order }: { order: Pick<Order, "id" | "status" | "method" | "payment_status" | "assigned_delivery_user_id" | "assigned_delivery_name"> }) {
  const { notify } = useApp(), qc = useQueryClient(), { ask } = useConfirmDialog(), [busy, setBusy] = useState(false);
  if (order.method !== "delivery") return null;
  async function go(action: "dispatch" | "deliver") {
    const name = order.assigned_delivery_name || "The delivery person";
    if (!(await ask(action === "dispatch" ? `${name} is leaving with the goods now? They are taken out of the stock.` : "The customer has the goods and has paid?", action === "dispatch" ? { title: "Send out this order", confirmLabel: "Send out" } : { title: "Finish this delivery", confirmLabel: "Delivered" }))) return;
    setBusy(true);
    try {
      await post(`/orders/${order.id}/transition`, { action }, key());
      await qc.invalidateQueries();
      notify(action === "dispatch" ? "The order is on its way." : "Delivered. Well done!");
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  }
  if (order.status === "ready" && order.assigned_delivery_user_id) return <Button variant="contained" startIcon={<DeliveryDiningOutlined />} disabled={busy} onClick={() => void go("dispatch")}>Send out now</Button>;
  if (order.status === "dispatched") return <Button variant="contained" startIcon={<CheckCircleOutlined />} disabled={busy || order.payment_status !== "paid"} onClick={() => void go("deliver")}>{order.payment_status === "paid" ? "Delivered" : "Record the payment first"}</Button>;
  return null;
}
