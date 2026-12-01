import type { DecimalInput, Money, Qty } from './money.js';
import { D } from './money.js';
import type { Unit } from './catalog.js';
import type { ApplyMovementInput, Ledger, Movement, MovementKind } from './ledger.js';

// Construtores de movimentação (Fase 3). Campos: data, responsável, motivo, documento, lote.
export interface MovementCommon {
  tenantId: string; skuId: string; storeId: string; warehouseId: string; lotId?: string | null;
  qty: DecimalInput; unit?: Unit; packagingFactor?: DecimalInput; cost?: DecimalInput;
  reason?: string; document?: string; responsible: string; actorId: string; occurredAt?: string; idempotencyKey: string; meta?: Record<string, unknown>;
}

function base(kind: MovementKind, c: MovementCommon): ApplyMovementInput {
  return {
    tenantId: c.tenantId, kind, skuId: c.skuId, storeId: c.storeId, warehouseId: c.warehouseId, lotId: c.lotId ?? null,
    qty: c.qty, unit: c.unit, packagingFactor: c.packagingFactor, cost: c.cost, reason: c.reason, document: c.document,
    responsible: c.responsible, actorId: c.actorId, occurredAt: c.occurredAt, idempotencyKey: c.idempotencyKey, meta: c.meta,
  };
}

// ENTRADA
export const purchaseIn = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('purchase_in', c));
export const customerReturnIn = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('customer_return_in', c));
export const adjustIn = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('adjust_in', c));
export const openingIn = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('opening_in', c));

// SAÍDA
export const saleOut = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('sale_out', c));
export const supplierReturnOut = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('supplier_return_out', c));
export const internalConsumption = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('internal_consumption', c));
export const adjustOut = (ledger: Ledger, c: MovementCommon): Movement => ledger.apply(base('adjust_out', c));

// PERDA / SHRINKAGE (com custo). Fonte §MVP-12.
export type LossKind = 'loss_breakage' | 'loss_expired' | 'loss_theft' | 'loss_other';
export const loss = (ledger: Ledger, kind: LossKind, c: MovementCommon): Movement => ledger.apply(base(kind, c));

/** Custo da perda = baseQty * cost. */
export function lossCost(m: Movement): Money { return m.totalCost ?? m.baseQty.times(m.cost ?? D(0)); }
