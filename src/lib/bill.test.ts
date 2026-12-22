import { describe, expect, it } from 'vitest';
import { billTotals, csvCell, upiLink } from './bill';
import { formatINR, parseINR } from './money';
import { addDays, zoned } from './dates';

const inc = { enabled: true, included: true }, exc = { enabled: true, included: false };

describe('billTotals', () => {
  it('taxes services and products at their own rate', () => {
    const t = billTotals([{ amount: 105000, rate_bp: 500 }, { amount: 118000, rate_bp: 1800 }], 0, 0, inc);
    expect(t).toMatchObject({ tax: 23000, taxable: 200000, total: 223000 });
    expect(t.byRate.map((r) => r.tax)).toEqual([5000, 18000]);
  });
  it('adds GST on top when prices exclude it', () => {
    expect(billTotals([{ amount: 100000, rate_bp: 500 }], 0, 5000, exc)).toMatchObject({ tax: 5000, total: 105000, due: 110000 });
  });
  it('ignores rates when GST is off', () => {
    expect(billTotals([{ amount: 100000, rate_bp: 500 }], 10000, 0, { enabled: false, included: true })).toMatchObject({ tax: 0, total: 90000, byRate: [] });
  });
  it('never loses a paisa to an awkward discount', () => {
    for (let d = 0; d < 400; d += 7) {
      const t = billTotals([{ amount: 33333, rate_bp: 500 }, { amount: 33333, rate_bp: 1800 }, { amount: 1, rate_bp: 0 }], d * 100 + 1, 0, inc);
      expect(t.total).toBe(t.sub - t.disc);
    }
  });
  it('handles an empty bill and an oversized discount', () => {
    expect(billTotals([], 500, 0, inc).total).toBe(0);
    expect(billTotals([{ amount: 100, rate_bp: 500 }], 500, 0, inc).total).toBe(0);
  });
});

it('builds a UPI link with rupees', () => {
  expect(upiLink('glow@okbank', 'Glow & Co', 123450, 'INV-1')).toBe('upi://pay?pa=glow@okbank&pn=Glow%20%26%20Co&am=1234.50&cu=INR&tn=INV-1');
});
it('makes safe CSV cells', () => {
  expect(csvCell('Nair, Anu')).toBe('"Nair, Anu"');
  expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
  expect(csvCell('-12.50')).toBe('-12.50');
});
it('parses and prints rupees', () => {
  expect(parseINR('₹1,500.5')).toBe(150050);
  expect(parseINR('abc')).toBeNull();
  expect(formatINR(12345678)).toBe('₹1,23,456.78');
});
it('keeps salon dates in the salon timezone', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(zoned('2026-12-22', '09:30').toISOString()).toBe('2026-12-22T04:00:00.000Z');
});
