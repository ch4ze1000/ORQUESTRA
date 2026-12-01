import Decimal from 'decimal.js';

// Dinheiro e quantidade: SEM float. Decimal de string. Ver PROMPTS-DESENVOLVIMENTO.md (Convenções globais).
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN, toExpNeg: -9, toExpPos: 30 });

export type DecimalInput = string | number | Decimal;
export type Money = Decimal; // BRL, escala 2
export type Qty = Decimal; // unidade base, escala 6

export const MONEY_SCALE = 2;
export const QTY_SCALE = 6;

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);

export function D(v: DecimalInput): Decimal {
  if (v instanceof Decimal) return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`número não finito: ${v}`);
    return new Decimal(v.toString());
  }
  const s = v.trim();
  if (s === '') throw new Error('string decimal vazia');
  return new Decimal(s);
}

export const isZero = (a: DecimalInput): boolean => D(a).isZero();
export const isNeg = (a: DecimalInput): boolean => D(a).isNegative();
export const isPos = (a: DecimalInput): boolean => D(a).greaterThan(0);
export const eq = (a: DecimalInput, b: DecimalInput): boolean => D(a).equals(D(b));
export const gt = (a: DecimalInput, b: DecimalInput): boolean => D(a).greaterThan(D(b));
export const gte = (a: DecimalInput, b: DecimalInput): boolean => D(a).greaterThanOrEqualTo(D(b));
export const lt = (a: DecimalInput, b: DecimalInput): boolean => D(a).lessThan(D(b));
export const lte = (a: DecimalInput, b: DecimalInput): boolean => D(a).lessThanOrEqualTo(D(b));
export const add = (a: DecimalInput, b: DecimalInput): Decimal => D(a).plus(D(b));
export const sub = (a: DecimalInput, b: DecimalInput): Decimal => D(a).minus(D(b));
export const mul = (a: DecimalInput, b: DecimalInput): Decimal => D(a).times(D(b));
export const div = (a: DecimalInput, b: DecimalInput): Decimal => D(a).div(D(b));
export const neg = (a: DecimalInput): Decimal => D(a).negated();
export const abs = (a: DecimalInput): Decimal => D(a).abs();

/** Arredonda para `scale` casas. Money=2, Qty=6. ROUND_HALF_EVEN por padrão. */
export function round(a: DecimalInput, scale = MONEY_SCALE, rounding = Decimal.ROUND_HALF_EVEN): Decimal {
  return D(a).toDecimalPlaces(scale, rounding);
}

/** String canônica para persistência (sem notação exponencial). */
export function toDb(a: DecimalInput, scale?: number): string {
  const d = scale === undefined ? D(a) : round(a, scale);
  return d.toFixed(scale === undefined ? d.decimalPlaces() ?? 0 : scale);
}

export const money = (v: DecimalInput): Money => round(v, MONEY_SCALE);
export const qty = (v: DecimalInput): Qty => round(v, QTY_SCALE);

/** Margem % = (preco - custo)/preco. null se preço 0. */
export function marginPct(cost: DecimalInput, price: DecimalInput): Decimal | null {
  const p = D(price);
  if (p.isZero()) return null;
  return sub(1, div(cost, p)).times(100);
}
