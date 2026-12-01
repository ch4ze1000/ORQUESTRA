import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { newId } from './ids.js';

// ================= API pública + webhooks (Fase 13) =================
// API versionada (/api/v1); webhooks; SDK-ready; idempotência. HMAC-SHA256 assinatura.
export const API_VERSION = 'v1';

export type WebhookEvent =
  | 'stock.changed' | 'movement.created' | 'movement.reversed'
  | 'low_stock' | 'stockout' | 'expiry_alert' | 'lot.blocked' | 'lot.recall'
  | 'po.created' | 'po.received' | 'nfe.imported' | 'pdv.sale' | 'inventory.adjusted';

export interface WebhookEnvelope<T = unknown> { id: string; event: WebhookEvent; version: string; tenantId: string; occurredAt: string; data: T; }

export function buildEvent<T>(event: WebhookEvent, tenantId: string, data: T, occurredAt?: string): WebhookEnvelope<T> {
  return { id: newId('evt'), event, version: API_VERSION, tenantId, occurredAt: occurredAt ?? new Date().toISOString(), data };
}

export function generateSecret(): string { return randomBytes(32).toString('hex'); }

/** Assinatura HMAC-SHA256 do corpo bruto. Header X-Orquestra-Signature: sha256=<hex>. */
export function signPayload(rawBody: string, secret: string): string { return `sha256=${createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`; }

export function verifySignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = signPayload(rawBody, secret);
  const a = Buffer.from(signature); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Idempotência de entrega de webhook (evita reprocessar). */
export class WebhookDedupe {
  private seen = new Set<string>();
  /** retorna true se é novo (processar); false se duplicado. */
  accept(eventId: string): boolean { if (this.seen.has(eventId)) return false; this.seen.add(eventId); return true; }
}

/** Backoff exponencial para retry (em ms); usado pelo worker/BullMQ. */
export function backoffMs(attempt: number, base = 1000, cap = 60_000): number { return Math.min(cap, base * 2 ** Math.max(0, attempt)); }
