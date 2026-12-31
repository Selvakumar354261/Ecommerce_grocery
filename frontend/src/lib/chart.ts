/** Short rupees for an axis, such as ₹12.5K. */
export const compact = (value: number) =>
  "₹" + new Intl.NumberFormat("en-IN", { notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);

/** Round axis steps (1, 2, 2.5 or 5 × a power of ten) covering the largest day. */
export function ticksFor(max: number) {
  const rough = Math.max(max, 4) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * power).find((x) => x >= rough)!;
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
