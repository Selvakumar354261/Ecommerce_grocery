import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { Button, IconButton } from "@mui/material";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import NotificationsActiveOutlined from "@mui/icons-material/NotificationsActiveOutlined";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, money } from "../../lib/api";
import { newSince } from "../../lib/orderFlow";
import type { Page } from "../../components/pagination";
import type { Order } from "../../lib/types";
import "./orders.css";

const KEY = "chinnu-order-sound", listeners = new Set<() => void>();
let loud = true;
try { loud = localStorage.getItem(KEY) !== "0"; } catch { /* Storage may be restricted. */ }
export const useSound = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => loud);
export function setSound(value: boolean) {
  loud = value;
  try { localStorage.setItem(KEY, value ? "1" : "0"); } catch { /* The choice then lasts until reload. */ }
  listeners.forEach((f) => f());
}
let speaker: AudioContext | undefined;
/** Three soft bell notes. Browsers allow sound only after the page was used, so a failure stays quiet. */
export function chime() {
  try {
    speaker ||= new AudioContext();
    void speaker.resume();
    [784, 988, 1319].forEach((pitch, i) => {
      const at = speaker!.currentTime + i * 0.16, tone = speaker!.createOscillator(), volume = speaker!.createGain();
      tone.type = "sine"; tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at); volume.gain.exponentialRampToValueAtTime(0.22, at + 0.02); volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      tone.connect(volume).connect(speaker!.destination); tone.start(at); tone.stop(at + 0.75);
    });
  } catch { /* No sound on this device. */ }
}

/** Watches for new online orders on every page of the workspace. Managers get their own branch from the server. */
export function useOrderWatch(enabled: boolean) {
  const qc = useQueryClient(), last = useRef<number | null>(null), [fresh, setFresh] = useState<Order[]>([]);
  const query = useQuery({ queryKey: ["order-watch"], enabled, refetchInterval: 20000, refetchIntervalInBackground: true, queryFn: () => api<Page<Order>>("/orders?status=active&page=1&page_size=10") });
  const page = query.data;
  useEffect(() => {
    if (!page) return;
    const found = newSince(last.current, page.items.map((o) => o.id));
    last.current = found.last;
    if (!found.fresh.length) return;
    setFresh((old) => [...page.items.filter((o) => found.fresh.includes(o.id)), ...old].slice(0, 3));
    if (loud) chime();
    void qc.invalidateQueries({ queryKey: ["staff-orders"] });
  }, [page]);
  return { waiting: (page?.counts?.placed || 0) + (page?.counts?.approval_pending || 0), fresh, dismiss: (id?: number) => setFresh((old) => (id ? old.filter((o) => o.id !== id) : [])) };
}

export function NewOrders({ orders, onClose }: { orders: Order[]; onClose: (id: number) => void }) {
  const navigate = useNavigate();
  return (
    <div className="order-pops" role="status">
      {orders.map((o) => (
        <div className="order-pop" key={o.id}>
          <span className="order-pop-bell"><NotificationsActiveOutlined /></span>
          <div><strong>New online order</strong><p>{o.customer_name} · {money(o.total)}</p><small>{o.method === "delivery" ? <DeliveryDiningOutlined /> : <ShoppingBagOutlined />}{o.method === "delivery" ? "Home delivery" : "Shop pickup"} · {o.branch_name}</small></div>
          <Button size="small" variant="contained" onClick={() => { onClose(o.id); navigate(`/workspace/orders?open=${o.id}`); }}>Open</Button>
          <IconButton size="small" aria-label="Close this message" onClick={() => onClose(o.id)}><CloseOutlined fontSize="small" /></IconButton>
        </div>
      ))}
    </div>
  );
}
