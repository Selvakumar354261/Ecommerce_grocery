export type ProductRate = { product_id: number; percentage: string; product_name?: string };
export type Rule = { id: number; cashier_id: number; effective_date: string; percentage: string; product_ids: number[]; product_rates: ProductRate[] };

/** Today's date in India as YYYY-MM-DD, whatever the computer's time zone. */
export function indiaDay(at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  return ['year', 'month', 'day'].map((type) => parts.find((p) => p.type === type)?.value || '').join('-');
}

/** First to last day of a YYYY-MM month, stopping at today. */
export function monthRange(month: string, today: string) {
  const [year, number] = month.split('-').map(Number);
  const last = `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, '0')}`;
  return { start: `${month}-01`, end: last < today ? last : today };
}

export function recentMonths(today: string, count: number) {
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length: count }, (_, back) => {
    const first = new Date(Date.UTC(year, month - 1 - back, 1));
    return { id: first.toISOString().slice(0, 7), name: first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
}

/** Latest start date on or before the day wins; for equal dates, the newest version. */
export function currentRule<T extends Rule>(rules: T[], cashier: number, day: string): T | undefined {
  return rules.filter((r) => r.cashier_id === cashier && r.effective_date <= day)
    .sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.id - a.id)[0];
}

export function describeRule(rule: Rule): string {
  const rest = Number(rule.percentage);
  const products = (count: number) => `${count} ${count === 1 ? 'product' : 'products'}`;
  if (!rule.product_rates.length) return rule.product_ids.length ? `${rest}% on ${products(rule.product_ids.length)}` : `${rest}% on all products`;
  const rates = rule.product_rates.map((r) => Number(r.percentage)), low = Math.min(...rates), high = Math.max(...rates);
  const text = `${low === high ? `${low}%` : `${low}% to ${high}%`} on ${products(rates.length)}`;
  const others = rule.product_ids.length ? rule.product_ids.length - rates.length : Infinity;
  return rest > 0 && others > 0 ? `${text}, ${rest}% on ${others === Infinity ? 'the rest' : `${others} more`}` : text;
}
