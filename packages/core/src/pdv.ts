import type { Ledger, Movement } from './ledger.js';
import type { DecimalInput } from './money.js';

// ================= PDV/ERP sync (Fase 5) =================
// Receber vendas em tempo real (API/webhook/arquivo); baixa automática; mapeamento PDV↔SKU;
// idempotência; offline-first + sincronização + resolução de conflito; evitar divergência. NÃO substituir PDV.

export interface PdvSaleItem { pdvCode: string; qty: DecimalInput; unitPrice?: DecimalInput; }
export interface PdvSaleEvent {
  source: string; // nome do PDV/ERP
  eventId: string; // id único no PDV -> idempotência
  tenantId: string; storeId: string; warehouseId: string;
  soldAt: string; // ISO
  operator?: string;
  items: PdvSaleItem[];
}

export interface PdvMapping { pdvCode: string; skuId: string; packagingFactor?: DecimalInput; }

export type ConflictStrategy = 'reject' | 'allow_negative_audited' | 'merge';

export interface PdvSyncResult { ok: boolean; applied: Movement[]; skipped: { pdvCode: string; reason: string }[]; }

/** Aplica baixa automática. Idempotente por (source,eventId,pdvCode). */
export function applyPdvSale(ledger: Ledger, event: PdvSaleEvent, mappings: PdvMapping[], actorId: string, conflict: ConflictStrategy = 'reject'): PdvSyncResult {
  const applied: Movement[] = [];
  const skipped: { pdvCode: string; reason: string }[] = [];
  for (const it of event.items) {
    const map = mappings.find((m) => m.pdvCode === it.pdvCode);
    if (!map) { skipped.push({ pdvCode: it.pdvCode, reason: 'produto PDV não mapeado' }); continue; }
    try {
      const mov = ledger.apply({
        tenantId: event.tenantId, kind: 'sale_out', skuId: map.skuId, storeId: event.storeId, warehouseId: event.warehouseId,
        qty: it.qty, packagingFactor: map.packagingFactor ?? 1, responsible: event.operator ?? 'PDV', actorId,
        occurredAt: event.soldAt, document: `PDV:${event.source}:${event.eventId}`,
        idempotencyKey: `pdv|${event.source}|${event.eventId}|${it.pdvCode}`,
        ...(conflict === 'allow_negative_audited' ? { allowNegative: true } : {}),
        meta: { source: event.source, eventId: event.eventId, channel: 'pdv', conflict },
      });
      applied.push(mov);
    } catch (err) {
      if (conflict === 'reject') skipped.push({ pdvCode: it.pdvCode, reason: (err as Error).message });
      else throw err;
    }
  }
  return { ok: skipped.length === 0, applied, skipped };
}

// ---- Offline-first + sincronização + resolução de conflito ----
export type SyncOp = { idempotencyKey: string; event: PdvSaleEvent };
export class OfflineQueue {
  private queue: SyncOp[] = [];
  enqueue(op: SyncOp): void { if (!this.queue.some((q) => q.idempotencyKey === op.idempotencyKey)) this.queue.push(op); }
  size(): number { return this.queue.length; }
  /** Sincroniza quando volta a rede. Retorna aplicados; mantém não aplicados. */
  sync(ledger: Ledger, mappings: PdvMapping[], actorId: string, conflict: ConflictStrategy = 'reject'): { applied: number; remaining: number; results: PdvSyncResult[] } {
    const remaining: SyncOp[] = [];
    const results: PdvSyncResult[] = [];
    let applied = 0;
    for (const op of this.queue) {
      const r = applyPdvSale(ledger, op.event, mappings, actorId, conflict);
      results.push(r);
      if (r.ok) applied += r.applied.length; else remaining.push(op); // conflito: mantém para retry/resolução
    }
    this.queue = remaining;
    return { applied, remaining: this.queue.length, results };
  }
}
