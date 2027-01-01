/** The path of an online order, in the words staff use. */
export type Step = { status: string; name: string; hint: string };
export const STEPS: Step[] = [
  { status: "placed", name: "New", hint: "Waiting for you to accept" },
  { status: "confirmed", name: "Accepted", hint: "Ready to be packed" },
  { status: "preparing", name: "Packing", hint: "Being packed now" },
  { status: "ready", name: "Ready", hint: "Packed and waiting" },
  { status: "dispatched", name: "On the way", hint: "With the delivery person" },
  { status: "completed", name: "Done", hint: "Handed over" },
];
type Flow = { status: string; display_status?: string; method: string };
/** A shop pickup is never "on the way". */
export const stepsFor = (order: Pick<Flow, "method">) => STEPS.filter((s) => order.method === "delivery" || s.status !== "dispatched");
export const stepIndex = (order: Flow) => stepsFor(order).findIndex((s) => s.status === (order.display_status || order.status));

const NAMES: Record<string, string> = { active: "In progress", approval_pending: "Needs approval", rejected: "Rejected", cancelled: "Cancelled", all: "All" };
export const stepName = (status: string) => STEPS.find((s) => s.status === status)?.name || NAMES[status] || status.replaceAll("_", " ");

/** Steps that need nothing but a tap. The others need a code, a payment or a person, so they open the order. */
export function quickStep(status: string): { action: string; label: string } | null {
  return { placed: { action: "confirm", label: "Accept order" }, confirmed: { action: "prepare", label: "Start packing" }, preparing: { action: "ready", label: "Packed, mark ready" } }[status] || null;
}
export function openLabel(order: Flow & { assigned_delivery_user_id?: number | null }) {
  if (order.status === "approval_pending") return "Decide";
  if (order.status === "ready") return order.method === "pickup" ? "Hand over" : order.assigned_delivery_user_id ? "Send out" : "Choose delivery person";
  return order.status === "dispatched" ? "Finish delivery" : "Open order";
}

const MINUTE = 60000;
export function ago(when: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(when)) / MINUTE);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
/** Time left before the reserved stock is let go. `soon` under fifteen minutes. */
export function timeLeft(until: string | null, now = Date.now()) {
  if (!until) return null;
  const minutes = Math.ceil((Date.parse(until) - now) / MINUTE);
  if (minutes <= 0) return { text: "Time is up", soon: true };
  return { text: minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`, soon: minutes <= 15 };
}

const EVENTS: Record<string, string> = {
  approval_pending: "Placed, outside the delivery area", placed: "Order placed", confirmed: "Accepted", vehicle_changed: "Vehicle changed", preparing: "Packing started", ready: "Packed and ready", delivery_assigned: "Delivery person chosen",
  dispatched: "Sent out", delivery_failed: "Could not be delivered", delivery_retry: "Back at the shop, trying again", payment_received: "Payment received", completed: "Handed over", cancelled: "Cancelled", rejected: "Rejected",
};
export const eventName = (status: string) => EVENTS[status] || status.replaceAll("_", " ");

/** Orders newer than the last one seen. Nothing is new the first time, so opening the page stays quiet. */
export function newSince(last: number | null, ids: number[]) {
  const top = Math.max(last ?? 0, ...ids);
  return { last: top, fresh: last === null ? [] : ids.filter((id) => id > last) };
}
export const greeting = (hour: number) => hour < 4 ? "Good night" : hour < 12 ? "Good morning" : hour < 16 ? "Good afternoon" : hour < 21 ? "Good evening" : "Good night";
