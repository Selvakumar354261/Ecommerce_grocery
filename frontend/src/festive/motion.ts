import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { showsOn, type Current } from "../lib/festivals";

/** Pausing holds for the whole visit and for every decoration at once. */
const KEY = "chinnu-festive-paused", listeners = new Set<() => void>();
let paused = false;
try { paused = sessionStorage.getItem(KEY) === "1"; } catch { /* Storage may be restricted. */ }
export const isPaused = () => paused;
export function setPaused(value: boolean) {
  paused = value;
  try { sessionStorage.setItem(KEY, value ? "1" : "0"); } catch { /* Storage may be restricted. */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const usePaused = () => useSyncExternalStore(subscribe, isPaused);

const still = window.matchMedia("(prefers-reduced-motion: reduce)");
export const useStill = () => useSyncExternalStore((f) => { still.addEventListener("change", f); return () => still.removeEventListener("change", f); }, () => still.matches);

/** Today's festival, asked again now and then so an open page follows the dates. The shop works without an answer. */
export function useFestival() {
  const { pathname, search } = useLocation();
  const query = useQuery({ queryKey: ["festival"], queryFn: () => api<Current | null>("/festival"), retry: false, refetchInterval: 300000 });
  const festival = query.data && showsOn(query.data.where, pathname, search) ? query.data : null;
  return { festival, pending: query.isPending };
}
