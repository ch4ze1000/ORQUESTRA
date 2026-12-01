import { add, D, type DecimalInput, type Qty, ZERO, sub } from './money.js';
import type { Ledger } from './ledger.js';

// ================= Inventário (Fase 7) =================
// Contagem total + cíclica/ABC; bloqueio durante contagem; divergência; ajuste; histórico.

export type CountType = 'total' | 'cyclic' | 'abc';
export type CountStatus = 'open' | 'counting' | 'review' | 'adjusted' | 'closed';

export interface CountLine { skuId: string; lotId?: string | null; systemQty: Qty; countedQty?: Qty; divergence?: Qty; }
export interface InventoryCount {
  id: string; tenantId: string; storeId: string; warehouseId: string; type: CountType; status: CountStatus;
  openedAt: string; closedAt?: string; openedBy: string; lines: CountLine[]; blocked: boolean; // bloqueio durante contagem
}

export interface CountHistoryEntry { countId: string; skuId: string; systemQty: string; countedQty: string; divergence: string; adjustedAt?: string; }

/** Divergência = contado - sistema. */
export function divergence(systemQty: DecimalInput, countedQty: DecimalInput): Qty { return sub(countedQty, systemQty); }

/** Aplica ajuste no ledger para linhas divergentes. Segregação/aprovação tratada no caller (RBAC + approvals). */
export function applyCountAdjustment(count: InventoryCount, line: CountLine, ledger: Ledger, ctx: { responsible: string; actorId: string; idempotencyKey: string; occurredAt?: string; reason?: string }): void {
  const counted = line.countedQty ?? line.systemQty;
  const diff = sub(counted, line.systemQty);
  if (diff.isZero()) return;
  const common = {
    tenantId: count.tenantId, skuId: line.skuId, storeId: count.storeId, warehouseId: count.warehouseId, lotId: line.lotId ?? null,
    qty: diff.abs(), responsible: ctx.responsible, actorId: ctx.actorId, occurredAt: ctx.occurredAt,
    document: `INV:${count.id}`, reason: ctx.reason ?? `inventário ${count.type}`, idempotencyKey: `${ctx.idempotencyKey}|${line.skuId}|${line.lotId ?? ''}`,
  };
  if (diff.greaterThan(0)) ledger.apply({ ...common, kind: 'adjust_in' });
  else ledger.apply({ ...common, kind: 'adjust_out' });
}

/** Curva ABC por valor de consumo (Pareto). DECIMAL exato (sem float); sharePct é % de saída. */
export function abcCurve(items: { id: string; value: DecimalInput }[]): { id: string; class: 'A' | 'B' | 'C'; sharePct: number }[] {
  const vals = items.map((i) => D(i.value));
  const total = vals.reduce((acc, v) => add(acc, v), ZERO);
  const hasTotal = total.greaterThan(0);
  const sorted = items.map((i, idx) => ({ id: i.id, value: vals[idx]! })).sort((a, b) => b.value.comparedTo(a.value));
  let cum = ZERO;
  return sorted.map((i) => {
    cum = add(cum, i.value);
    // classe por comparação DECIMAL exata (cum*100 <= 80*total), sem float na fronteira
    const cls = cum.times(100).lessThanOrEqualTo(total.times(80)) ? 'A' : cum.times(100).lessThanOrEqualTo(total.times(95)) ? 'B' : 'C';
    return { id: i.id, class: cls, sharePct: hasTotal ? i.value.div(total).times(100).toNumber() : 0 }; // sharePct é % de saída
  });
}
