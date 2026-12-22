// Bill arithmetic. Mirrors checkout() in the database exactly: the bill discount
// is shared across lines with a running total, then GST is worked out per line.
export type TaxLine = { amount: number; rate_bp: number };
export type TaxRow = { rate_bp: number; taxable: number; tax: number };

/** round(a / b), halves up, without floating point. */
export function divRound(a: bigint, b: bigint): number {
  return Number((2n * a + b) / (2n * b));
}

export function billTotals(lines: TaxLine[], discount: number, tip: number, gst: { enabled: boolean; included: boolean }) {
  const sub = lines.reduce((a, l) => a + l.amount, 0);
  const disc = Math.min(Math.max(discount, 0), sub);
  const net = sub - disc;
  let cum = 0, prev = 0, tax = 0, taxable = 0;
  const rows = new Map<number, TaxRow>();
  for (const l of lines) {
    cum += l.amount;
    const upto = sub === 0 ? 0 : divRound(BigInt(cum) * BigInt(net), BigInt(sub));
    const share = upto - prev;
    prev = upto;
    const rate = gst.enabled ? l.rate_bp : 0;
    const t = divRound(BigInt(share) * BigInt(rate), BigInt(gst.included ? 10000 + rate : 10000));
    const base = gst.included ? share - t : share;
    tax += t; taxable += base;
    const row = rows.get(rate) ?? { rate_bp: rate, taxable: 0, tax: 0 };
    row.taxable += base; row.tax += t;
    rows.set(rate, row);
  }
  const total = taxable + tax;
  return { sub, disc, tax, taxable, total, due: total + Math.max(tip, 0),
    byRate: [...rows.values()].filter((r) => r.tax > 0).sort((a, b) => a.rate_bp - b.rate_bp) };
}

/** Standard UPI payment link: any UPI app opens it with the amount filled in. */
export function upiLink(vpa: string, name: string, paise: number, note: string) {
  const q = Object.entries({ pa: vpa, pn: name, am: (paise / 100).toFixed(2), cu: 'INR', tn: note })
    .map(([k, v]) => `${k}=${k === 'pa' ? v : encodeURIComponent(v)}`).join('&');
  return `upi://pay?${q}`;
}

/** One CSV cell: quoted when needed, and never run as a formula by Excel. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
