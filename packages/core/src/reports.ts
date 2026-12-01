import { D, type DecimalInput, type Money, type Qty, ZERO, add, sub } from './money.js';
import type { Ledger, Movement } from './ledger.js';
import { LOSS_KINDS } from './ledger.js';
import { abcCurve } from './inventory.js';

// ================= Relatórios & dashboards (Fase 11) =================
// Saldo; movimentações/kardex; ABC; CMV; margem; perdas/shrinkage; ruptura; giro/cobertura; compras; fornecedor;
// forecast vs realizado; export CSV/Excel/PDF; dashboard rápido. (CSV nativo; Excel/PDF via worker — pendência.)

export interface SaldoRow { skuId: string; storeId: string; warehouseId: string; atual: string; reservado: string; disponivel: string; emTransito: string; bloqueado: string; }

export function saldoReport(ledger: Ledger, tenantId: string, keys: { skuId: string; storeId: string; warehouseId: string }[]): SaldoRow[] {
  return keys.map((k) => {
    const b = ledger.balanceForSku(tenantId, k.skuId, k.storeId, k.warehouseId);
    return { ...k, atual: b.atual.toString(), reservado: b.reservado.toString(), disponivel: b.disponivel.toString(), emTransito: b.emTransito.toString(), bloqueado: b.bloqueado.toString() };
  });
}

/** CMV (custo das mercadorias vendidas) = saída 'sale_out' * custo. */
export function cmv(movements: Movement[], costOf: (m: Movement) => DecimalInput): Money {
  return movements.filter((m) => m.kind === 'sale_out').reduce<Money>((acc, m) => add(acc, m.baseQty.times(D(costOf(m)))), ZERO);
}

/** Receita = sale_out * preço. Margem = (receita - CMV)/receita. */
export function revenue(movements: Movement[], priceOf: (m: Movement) => DecimalInput): Money {
  return movements.filter((m) => m.kind === 'sale_out').reduce<Money>((acc, m) => add(acc, m.baseQty.times(D(priceOf(m)))), ZERO);
}

export function marginPctFromTotals(totalRevenue: DecimalInput, totalCmv: DecimalInput): Qty | null {
  const r = D(totalRevenue); if (r.isZero()) return null; return sub(r, totalCmv).div(r).times(100);
}

/** Perdas/shrinkage com custo. */
export function shrinkage(movements: Movement[]): { totalCost: Money; byKind: Record<string, string>; totalQty: string } {
  let totalCost = ZERO; let totalQty = ZERO; const byKind: Record<string, string> = {};
  for (const m of movements.filter((x) => (LOSS_KINDS as readonly string[]).includes(x.kind))) {
    const cost = m.totalCost ?? m.baseQty.times(m.cost ?? D(0));
    totalCost = add(totalCost, cost); totalQty = add(totalQty, m.baseQty);
    byKind[m.kind] = (D(byKind[m.kind] ?? '0').plus(cost)).toString();
  }
  return { totalCost: totalCost.toDecimalPlaces(2), byKind, totalQty: totalQty.toString() };
}

/** Ruptura: disponível <= 0. */
export function ruptura(saldo: { skuId: string; disponivel: DecimalInput }[]): string[] { return saldo.filter((s) => D(s.disponivel).lessThanOrEqualTo(0)).map((s) => s.skuId); }

/** Giro (turnover) = CMV / estoque médio. Cobertura(dias) = estoque médio / demanda diária. */
export function giroCobertura(cmvValue: DecimalInput, avgInventoryValue: DecimalInput, avgDailyDemandQty: DecimalInput, avgInventoryQty: DecimalInput): { giro: Qty | null; coberturaDias: Qty | null } {
  const inv = D(avgInventoryValue); const daily = D(avgDailyDemandQty); const invQ = D(avgInventoryQty);
  return { giro: inv.isZero() ? null : D(cmvValue).div(inv), coberturaDias: daily.isZero() ? null : invQ.div(daily) };
}

export const abc = abcCurve;

/** Compras no período. */
export function comprasReport(movements: Movement[]): { totalQty: string; totalCost: string; bySupplier: Record<string, string> } {
  let totalQty = ZERO; let totalCost = ZERO; const bySupplier: Record<string, string> = {};
  for (const m of movements.filter((x) => x.kind === 'purchase_in')) {
    totalQty = add(totalQty, m.baseQty); const cost = m.totalCost ?? m.baseQty.times(m.cost ?? D(0)); totalCost = add(totalCost, cost);
    const sup = (m.meta?.['supplierId'] as string) ?? 'desconhecido'; bySupplier[sup] = (D(bySupplier[sup] ?? '0').plus(cost)).toString();
  }
  return { totalQty: totalQty.toString(), totalCost: totalCost.toDecimalPlaces(2).toString(), bySupplier };
}

// ---- CSV export ----
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  if (rows.length === 0) return '';
  const cols = columns ?? Object.keys(rows[0]!);
  const esc = (v: unknown): string => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = cols.map(esc).join(',');
  const body = rows.map((r) => cols.map((c) => esc(r[c])).join(',')).join('\n');
  return `${head}\n${body}`;
}
