export type Unit = { symbol: string; name: string; decimal_places: number; default_min_qty: string; default_step: string; default_max_qty: string };
export type ManagedUnit = Unit & { id: number; own: boolean; products: number };

/** Common units that are not in the standard list. `parts` means 0.25 or 1.5 can be sold too. */
export const IDEAS = [
  { symbol: "tray", name: "Tray", parts: false }, { symbol: "dozen", name: "Dozen", parts: false }, { symbol: "pack", name: "Pack", parts: false },
  { symbol: "piece", name: "Piece", parts: false }, { symbol: "crate", name: "Crate", parts: false }, { symbol: "jar", name: "Jar", parts: false },
  { symbol: "roll", name: "Roll", parts: false }, { symbol: "quintal", name: "Quintal (100 kg)", parts: true }, { symbol: "metre", name: "Metre", parts: true },
];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const ideasLeft = (units: Pick<Unit, "symbol" | "name">[]) => IDEAS.filter((idea) => !units.some((u) => same(u.symbol, idea.symbol) || same(u.name, idea.name)));

/** What is wrong with a new or changed unit, in the shop's words. Empty when it can be saved. */
export function unitProblem(symbol: string, name: string, others: Pick<Unit, "symbol" | "name">[]) {
  if (!/\p{L}/u.test(symbol)) return "Enter a short name with letters, for example tray.";
  if (symbol.trim().length > 20) return "Keep the short name to 20 letters.";
  if (name.trim().length < 2) return "Enter the full name.";
  const twin = others.find((u) => same(u.symbol, symbol) || same(u.name, name) || same(u.symbol, name) || same(u.name, symbol));
  return twin ? `${twin.name} (${twin.symbol}) is already in the list.` : "";
}
