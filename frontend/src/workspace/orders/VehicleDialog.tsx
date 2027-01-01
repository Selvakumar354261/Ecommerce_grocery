import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Skeleton } from "@mui/material";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order } from "../../lib/types";
import { VehicleArt } from "../deliveries/VehicleArt";

type Choice = { id: number; name: string; delivery_fee: string; total: string };
type Ride = Pick<Order, "id" | "number" | "status" | "method" | "payment_status" | "delivery_distance_km" | "vehicle_type_id" | "vehicle_name" | "vehicle_priced" | "items">;

/** The branch picks the vehicle while accepting a home delivery, or changes it before the goods leave. */
export function VehicleDialog({ order, onClose }: { order: Ride; onClose: () => void }) {
  const { notify } = useApp(), qc = useQueryClient(), accepting = order.status === "placed";
  const [picked, setPicked] = useState(order.vehicle_type_id || 0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const query = useQuery({ queryKey: ["order-vehicles", order.id, order.status], queryFn: () => api<Choice[]>(`/orders/${order.id}/vehicles`), staleTime: 0, gcTime: 0 });
  const choices = query.data || [], choice = choices.find((v) => v.id === picked);
  useEffect(() => { if (!picked && choices.length === 1) setPicked(choices[0].id); }, [choices, picked]);
  async function save() {
    setBusy(true); setError("");
    try {
      if (accepting) await post(`/orders/${order.id}/transition`, { action: "confirm", ...(choice ? { vehicle_type_id: choice.id } : {}) }, key());
      else await api(`/orders/${order.id}/vehicle`, { method: "PUT", body: JSON.stringify({ vehicle_type_id: picked }) });
      await qc.invalidateQueries();
      notify(accepting ? `${order.number} accepted${choice ? `. ${choice.name}, delivery ${money(choice.delivery_fee)}` : ""}.` : `${order.number} now goes by ${choice?.name}.`);
      onClose();
    } catch (e) { setError((e as Error).message); void query.refetch(); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <DialogTitle>{accepting ? `Accept ${order.number}` : `Vehicle for ${order.number}`}</DialogTitle>
      <DialogContent>
        {(error || query.isError) && <Alert severity="error" sx={{ mb: 2 }}>{error || query.error?.message}</Alert>}
        <p className="ride-load"><b>{Number(order.delivery_distance_km || 0)} km away.</b> {order.items.map((i) => `${quantity(i.quantity)} ${i.unit} ${i.name}`).join(", ")}</p>
        {query.isPending ? <Skeleton height={160} /> : choices.length ? <>
          <h3 className="ride-ask">Which vehicle takes it?</h3>
          <div className="ride-list" role="radiogroup" aria-label="Vehicle">
            {choices.map((v) => (
              <label key={v.id} className={picked === v.id ? "on" : ""}>
                <input type="radio" name="vehicle" checked={picked === v.id} disabled={busy} onChange={() => setPicked(v.id)} />
                <VehicleArt name={v.name} /><strong>{v.name}</strong><span>{Number(v.delivery_fee) ? money(v.delivery_fee) : "Free delivery"}</span><small>Customer pays {money(v.total)}</small>
              </label>
            ))}
          </div>
          <p className="ride-note">{!order.vehicle_priced ? "The customer already knows this delivery charge, so it stays the same." : accepting ? "The customer sees the vehicle and the charge at once, and can cancel until you start packing." : order.status === "confirmed" ? "The customer sees the new charge at once." : "Packing has started, so the charge can go down but not up."}</p>
        </> : query.isSuccess && <Alert severity="info">No vehicle has a charge for this distance, so the branch charge is used.</Alert>}
      </DialogContent>
      <DialogActions><Button disabled={busy} onClick={onClose}>Back</Button><Button variant="contained" disabled={busy || !query.isSuccess || (choices.length > 0 && !choice) || (!accepting && picked === order.vehicle_type_id)} onClick={() => void save()}>{busy ? "One moment…" : accepting ? "Accept order" : "Use this vehicle"}</Button></DialogActions>
    </Dialog>
  );
}

/** The chosen vehicle, with a way to change it until the goods leave. */
export function OrderVehicle({ order }: { order: Ride }) {
  const [open, setOpen] = useState(false);
  if (order.method !== "delivery" || !order.vehicle_name) return null;
  const canChange = ["confirmed", "preparing", "ready"].includes(order.status) && order.payment_status !== "paid";
  return (
    <div className="ride-chosen"><LocalShippingOutlined /><span>Goes by <b>{order.vehicle_name}</b></span>{canChange && <Button size="small" onClick={() => setOpen(true)}>Change vehicle</Button>}{open && <VehicleDialog order={order} onClose={() => setOpen(false)} />}</div>
  );
}
