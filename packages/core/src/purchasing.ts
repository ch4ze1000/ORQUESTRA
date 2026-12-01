import { D, type DecimalInput, type Money, type Qty, ZERO, add, mul, sub } from './money.js';
import type { Ledger } from './ledger.js';

// ================= Compras & reposição (Fase 6) =================
// Ponto de pedido; mín/máx/reposição; sugestão; lista de compras; pedido ao fornecedor; recebimento parcial;
// prazo/lead time; pedido mínimo; comparação fornecedor/preço; múltiplas listas de preço.

export interface ReorderInput {
  available: Qty; reserved?: Qty; emTransito?: Qty;
  minStock: Qty; maxStock?: Qty; reorderPoint: Qty; reorderQty?: Qty;
  avgDailyDemand?: Qty; leadTimeDays?: number; safetyStock?: Qty;
}

/** Ponto de reposição = demanda média diária * lead time + safety stock (se não informado explicitamente). */
export function reorderPoint(inp: { avgDailyDemand?: Qty; leadTimeDays?: number; safetyStock?: Qty; explicit?: Qty }): Qty {
  if (inp.explicit) return inp.explicit;
  const daily = inp.avgDailyDemand ?? ZERO;
  const lt = D(inp.leadTimeDays ?? 0);
  const ss = inp.safetyStock ?? ZERO;
  return add(mul(daily, lt), ss);
}

export function needsReorder(inp: ReorderInput): boolean {
  const pos = add(sub(inp.available, inp.reserved ?? ZERO), inp.emTransito ?? ZERO);
  const rp = reorderPoint({ avgDailyDemand: inp.avgDailyDemand, leadTimeDays: inp.leadTimeDays, safetyStock: inp.safetyStock, explicit: inp.reorderPoint });
  return pos.lessThanOrEqualTo(rp);
}

/** Quantidade sugerida = (alvo - posição), alvo=maxStock ou reorderPoint+reorderQty; considera em trânsito. */
export function suggestedQty(inp: ReorderInput): Qty {
  const pos = add(sub(inp.available, inp.reserved ?? ZERO), inp.emTransito ?? ZERO);
  const target = inp.maxStock ?? add(inp.reorderPoint, inp.reorderQty ?? inp.minStock);
  let suggest = sub(target, pos);
  if (suggest.isNegative()) suggest = ZERO;
  return suggest;
}

// ---- Pedido de compra ----
export type PoStatus = 'draft' | 'pending_approval' | 'approved' | 'sent' | 'partially_received' | 'received' | 'cancelled';
export interface PurchaseOrderItem { skuId: string; orderedQtyBase: Qty; receivedQtyBase: Qty; expectedPriceBase?: Money; supplierCode?: string; }
export interface PurchaseOrder {
  id: string; tenantId: string; supplierId: string; storeId: string; warehouseId: string; status: PoStatus;
  items: PurchaseOrderItem[]; leadTimeDays?: number; minOrder?: Qty; createdBy: string; createdAt: string; notes?: string;
}

export function receivePoItem(po: PurchaseOrder, skuId: string, qtyBase: DecimalInput, ledger: Ledger, ctx: { responsible: string; actorId: string; lotId?: string | null; idempotencyKey: string; document?: string; occurredAt?: string }): { po: PurchaseOrder } {
  const item = po.items.find((i) => i.skuId === skuId);
  if (!item) throw new Error(`item não está no pedido: ${skuId}`);
  const q = D(qtyBase);
  // recebimento parcial + entrada no ledger (purchase_in) atômico
  ledger.apply({
    tenantId: po.tenantId, kind: 'purchase_in', skuId, storeId: po.storeId, warehouseId: po.warehouseId, lotId: ctx.lotId ?? null,
    qty: q, responsible: ctx.responsible, actorId: ctx.actorId, document: ctx.document ?? `PO:${po.id}`, occurredAt: ctx.occurredAt,
    idempotencyKey: ctx.idempotencyKey, meta: { poId: po.id },
  });
  item.receivedQtyBase = add(item.receivedQtyBase, q);
  po.status = po.items.every((i) => i.receivedQtyBase.greaterThanOrEqualTo(i.orderedQtyBase)) ? 'received'
    : po.items.some((i) => i.receivedQtyBase.greaterThan(0)) ? 'partially_received' : po.status;
  return { po };
}

// ---- Comparação fornecedor/preço + múltiplas listas ----
export interface SupplierQuote { supplierId: string; price: Money; packageFactor?: Qty; leadTimeDays?: number; minOrder?: Qty; priceList?: string; }
export interface RankedQuote extends SupplierQuote { pricePerBase: Money; }

export function rankQuotes(quotes: SupplierQuote[]): RankedQuote[] {
  return quotes.map((q) => ({ ...q, pricePerBase: D(q.price).div(D(q.packageFactor ?? 1)) })).sort((a, b) => a.pricePerBase.comparedTo(b.pricePerBase) || (a.leadTimeDays ?? 0) - (b.leadTimeDays ?? 0));
}

/** Lista de compras consolidada. */
export interface ShoppingListItem { skuId: string; storeId: string; warehouseId: string; suggestedQtyBase: Qty; reason: string; }
