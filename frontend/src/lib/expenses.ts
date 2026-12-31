/** Expenses in plain words, and the form's rules. The server decides what is saved. */
export type Method = "cash" | "upi" | "card" | "bank";
export type Expense = {
  id: number; branch_id: number; branch_name: string; category: string; amount: string; spent_on: string; paid_to: string; note: string; method: Method;
  shift_id: number | null; till: string | null; till_closed: boolean; bill: string | null; added_by: string | null; created_at: string; removed_at: string | null; removed_by: string | null; remove_reason: string | null;
};
export type Summary = {
  total: string; previous: string; count: number; kinds: { name: string; total: string; count: number }[]; methods: { name: Method; total: string; count: number }[];
  branches: { id: number; name: string; total: string }[]; trend: { day: string; total: string }[];
};
export type Draft = { branch_id: number; category: string; amount: string; spent_on: string; paid_to: string; note: string; method: Method; shift_id: number | null };

export const methodName: Record<Method, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" };
export const paidBy = (e: Pick<Expense, "method" | "till">) => (e.till ? `Cash from ${e.till}’s till` : methodName[e.method]);

export const blankDraft = (branch: number, today: string): Draft => ({ branch_id: branch, category: "", amount: "", spent_on: today, paid_to: "", note: "", method: "cash", shift_id: null });
export const draftOf = (e: Expense): Draft => ({ branch_id: e.branch_id, category: e.category, amount: String(Number(e.amount)), spent_on: e.spent_on, paid_to: e.paid_to, note: e.note, method: e.method, shift_id: e.shift_id });
/** The same expense again, paid today. A till has to be chosen afresh. */
export const againOf = (e: Expense, today: string): Draft => ({ ...draftOf(e), spent_on: today, shift_id: null });

export function problemOf(d: Draft, today: string): string {
  const amount = Number(d.amount);
  if (!d.branch_id) return "Choose the branch.";
  if (d.category.trim().length < 2) return "Choose what the money was for.";
  if (!(amount > 0) || amount > 10000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return "Enter the amount in rupees.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.spent_on) || d.spent_on > today || d.spent_on < "2000-01-01") return "Choose a date up to today.";
  return "";
}

/** Rows of the same day under one heading, with that day's total on this page. */
export function byDay(rows: Expense[]) {
  const days = new Map<string, Expense[]>();
  for (const row of rows) days.set(row.spent_on, [...(days.get(row.spent_on) || []), row]);
  return [...days].map(([day, items]) => ({ day, items, total: items.reduce((sum, x) => sum + Math.round(Number(x.amount) * 100), 0) / 100 }));
}

/** "₹12.40 of every ₹100 sold", or "" when nothing was sold. */
export function shareOfSales(spent: number, sales: number): string {
  if (!(sales > 0) || !(spent > 0)) return "";
  const share = (spent / sales) * 100;
  return `₹${share < 100 ? (Math.round(share * 10) / 10).toLocaleString("en-IN") : Math.round(share).toLocaleString("en-IN")} of every ₹100 sold`;
}
/** How this period compares with the same number of days before it. */
export function compared(now: number, before: number): { text: string; more: boolean } | null {
  if (!(before > 0)) return null;
  const change = Math.round(((now - before) / before) * 100);
  return change === 0 ? { text: "About the same as before", more: false } : { text: `${Math.abs(change).toLocaleString("en-IN")}% ${change > 0 ? "more" : "less"} than before`, more: change > 0 };
}
