import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import ArrowDropUp from "@mui/icons-material/ArrowDropUp";
import { money } from "../../lib/api";
import { changeOf } from "../../lib/salesReport";

/** An arrow and words, so the meaning never rests on colour. `plain` is for figures where more is neither good nor bad. */
export function Change({ now, before, plain = false }: { now: string | number; before: string | number | null | undefined; plain?: boolean }) {
  const change = changeOf(now, before);
  if (!change) return null;
  return <span className={`report-change ${plain ? "same" : change.way}`}>{change.way === "up" ? <ArrowDropUp /> : change.way === "down" ? <ArrowDropDown /> : null}{change.text}</span>;
}

/** The difference itself, always with its sign: +₹1,200.00 or −₹350.00. */
export function Gap({ now, before, count = false }: { now: string | number; before: string | number; count?: boolean }) {
  const gap = Math.round((Number(now) - Number(before)) * 100) / 100, size = Math.abs(gap);
  return <span className="report-gap">{gap > 0 ? "+" : gap < 0 ? "−" : ""}{count ? size.toLocaleString("en-IN") : money(size)}</span>;
}
