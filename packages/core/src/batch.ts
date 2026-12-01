import type { Qty } from './money.js';

// Lote + validade + bloqueio + recall + rastreabilidade. Fonte §MVP-8 + regulação sanitária.
export type BatchId = string;

export interface Batch {
  id: BatchId;
  tenantId: string;
  skuId: string;
  storeId: string;
  warehouseId: string;
  code: string; // número do lote
  manufacturedAt?: string; // ISO
  expiresAt?: string; // ISO (validade); perecível exige
  receivedAt: string; // ISO (para FIFO)
  blocked: boolean;
  blockReason?: string;
  recall?: boolean; // recall/saída de mercado de marca
  supplierId?: string;
  supplierBatchCode?: string; // rastreabilidade fonte
  nfeKey?: string; // chave NF-e de origem (rastreabilidade)
  quantity: Qty; // informativo; saldo real vem do ledger por lote
}

export type ExpiryAlert = 'D-7' | 'D-3' | 'D-1' | 'EXPIRED' | 'OK' | 'NO_EXPIRY';

export const EXPIRY_ALERT_DAYS: readonly number[] = [7, 3, 1]; // D-7/D-3/D-1

/** Status de validade relativo a `now` (ISO). */
export function expiryStatus(expiresAt: string | undefined, nowIso: string): ExpiryAlert {
  if (!expiresAt) return 'NO_EXPIRY';
  const exp = new Date(expiresAt).getTime();
  const now = new Date(nowIso).getTime();
  if (Number.isNaN(exp)) return 'NO_EXPIRY';
  const msDay = 24 * 60 * 60 * 1000;
  const daysLeft = Math.floor((exp - now) / msDay);
  if (daysLeft < 0) return 'EXPIRED';
  if (daysLeft <= 1) return 'D-1';
  if (daysLeft <= 3) return 'D-3';
  if (daysLeft <= 7) return 'D-7';
  return 'OK';
}

export function isUsable(batch: Batch, nowIso: string): boolean {
  if (batch.blocked || batch.recall) return false;
  if (expiryStatus(batch.expiresAt, nowIso) === 'EXPIRED') return false;
  return true;
}

/** Ordenação FEFO: validade mais cedo primeiro; sem validade por último. */
export function fefoCompare(a: Batch, b: Batch): number {
  const ae = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
  const be = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
  if (ae !== be) return ae - be;
  return new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime();
}

/** Ordenação FIFO: recebido primeiro. */
export function fifoCompare(a: Batch, b: Batch): number {
  return new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime();
}
