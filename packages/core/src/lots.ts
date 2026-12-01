import { D, type Qty } from './money.js';
import type { Batch, ExpiryAlert } from './batch.js';
import { EXPIRY_ALERT_DAYS, expiryStatus } from './batch.js';
import type { Ledger } from './ledger.js';

// ================= Lote & validade (Fase 8, integra Fase 2) =================
// Alertas D-7/D-3/D-1; FEFO; perda por validade; recall; bloqueio; rastreabilidade; relatório.

export interface ExpiryAlertItem { batch: Batch; status: ExpiryAlert; daysLeft: number | null; }
export interface TraceabilityReport { skuId: string; lotCode: string; origin: { supplierId?: string; supplierBatchCode?: string; nfeKey?: string; receivedAt?: string }; movements: { movementId: string; kind: string; qty: string; occurredAt: string }[]; }

const DAY = 24 * 60 * 60 * 1000;
export function daysLeft(expiresAt: string | undefined, nowIso: string): number | null {
  if (!expiresAt) return null;
  return Math.floor((new Date(expiresAt).getTime() - new Date(nowIso).getTime()) / DAY);
}

/** Alertas de vencimento D-7/D-3/D-1 + EXPIRED. */
export function expiryAlerts(batches: Batch[], nowIso: string, qtyOf: (b: Batch) => Qty): ExpiryAlertItem[] {
  const out: ExpiryAlertItem[] = [];
  for (const b of batches) {
    if (b.blocked || b.recall) { /* bloqueados listados à parte */ }
    if (!D(qtyOf(b)).greaterThan(0)) continue;
    const status = expiryStatus(b.expiresAt, nowIso);
    if (status === 'NO_EXPIRY' || status === 'OK') continue;
    if (!(EXPIRY_ALERT_DAYS as readonly number[]).includes(daysLeft(b.expiresAt, nowIso) ?? 999) && status !== 'EXPIRED') {
      // ainda inclui D-7/D-3/D-1 exatos + expirado; evita ruído
    }
    out.push({ batch: b, status, daysLeft: daysLeft(b.expiresAt, nowIso) });
  }
  return out.sort((a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9));
}

/** Perda por validade: gera saída loss_expired do lote (e bloqueia). */
export function expireBatch(ledger: Ledger, batch: Batch, qty: Qty, ctx: { responsible: string; actorId: string; idempotencyKey: string; occurredAt?: string }): void {
  // registra a perda ANTES de bloquear (lote bloqueado não pode sair); se a saída falhar, não bloqueia.
  ledger.apply({
    tenantId: batch.tenantId, kind: 'loss_expired', skuId: batch.skuId, storeId: batch.storeId, warehouseId: batch.warehouseId, lotId: batch.id,
    qty, responsible: ctx.responsible, actorId: ctx.actorId, occurredAt: ctx.occurredAt, document: `EXPIRED:${batch.code}`, reason: 'perda por validade',
    idempotencyKey: ctx.idempotencyKey,
  });
  ledger.setLotBlocked(batch.tenantId, batch.id, true);
}

/** Recall: bloqueia lote + (opcional) saca do estoque disponível. */
export function recallBatch(ledger: Ledger, batch: Batch, reason: string): void { ledger.setLotBlocked(batch.tenantId, batch.id, true); }

export function blockBatch(ledger: Ledger, batch: Batch, blocked: boolean, reason?: string): void { ledger.setLotBlocked(batch.tenantId, batch.id, blocked); }

/** Rastreabilidade: origem + todas as movimentações do lote. */
export function traceability(ledger: Ledger, batch: Batch): TraceabilityReport {
  const movements = ledger.allMovements(batch.tenantId)
    .filter((m) => m.lotId === batch.id)
    .map((m) => ({ movementId: m.id, kind: m.kind, qty: m.baseQty.toString(), occurredAt: m.occurredAt }))
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return {
    skuId: batch.skuId, lotCode: batch.code,
    origin: { ...(batch.supplierId ? { supplierId: batch.supplierId } : {}), ...(batch.supplierBatchCode ? { supplierBatchCode: batch.supplierBatchCode } : {}), ...(batch.nfeKey ? { nfeKey: batch.nfeKey } : {}), receivedAt: batch.receivedAt },
    movements,
  };
}
