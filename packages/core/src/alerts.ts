import { D, type Qty } from './money.js';
import type { Batch } from './batch.js';
import { expiryAlerts } from './lots.js';
import type { Ledger } from './ledger.js';
import type { PurchaseOrder } from './purchasing.js';

// ================= Alertas (Fase 10) =================
// Mínimo/ruptura; validade; divergência; pedido pendente; reposição sugerida; canais e-mail/WhatsApp/app.
export type AlertType = 'min_stock' | 'rupture' | 'expiry' | 'divergence' | 'pending_po' | 'reorder_suggested';
export type Channel = 'email' | 'whatsapp' | 'app';
export type Severity = 'info' | 'warning' | 'critical';

export interface Alert { id: string; tenantId: string; type: AlertType; skuId?: string; storeId?: string; message: string; severity: Severity; createdAt: string; channel: Channel; }

let seq = 0;
function mk(tenantId: string, type: AlertType, message: string, severity: Severity, channel: Channel, extra?: { skuId?: string; storeId?: string }): Alert {
  seq += 1;
  return { id: `alert_${seq}`, tenantId, type, message, severity, createdAt: new Date().toISOString(), channel, ...(extra?.skuId ? { skuId: extra.skuId } : {}), ...(extra?.storeId ? { storeId: extra.storeId } : {}) };
}

export function minStockAlert(tenantId: string, skuId: string, storeId: string, disponivel: Qty, minStock: Qty, channel: Channel = 'app'): Alert | null {
  const d = D(disponivel);
  const m = D(minStock);
  if (d.greaterThan(m)) return null;
  const type: AlertType = d.isZero() || d.isNegative() ? 'rupture' : 'min_stock';
  return mk(tenantId, type, `SKU ${skuId} em ${type === 'rupture' ? 'ruptura' : 'estoque mínimo'} (${d.toString()}/${m.toString()})`, type === 'rupture' ? 'critical' : 'warning', channel, { skuId, storeId });
}

export function expiryAlertsForBatches(tenantId: string, batches: Batch[], nowIso: string, qtyOf: (b: Batch) => Qty, channel: Channel = 'app'): Alert[] {
  return expiryAlerts(batches, nowIso, qtyOf).map((e) => mk(tenantId, 'expiry', `Lote ${e.batch.code} (${e.batch.skuId}) ${e.status}`, e.status === 'EXPIRED' ? 'critical' : 'warning', channel, { skuId: e.batch.skuId, storeId: e.batch.storeId }));
}

export function divergenceAlert(tenantId: string, skuId: string, storeId: string, divergence: Qty, channel: Channel = 'app'): Alert | null {
  if (divergence.isZero()) return null;
  return mk(tenantId, 'divergence', `Divergência ${divergence.toString()} em ${skuId}`, 'warning', channel, { skuId, storeId });
}

export function pendingPoAlerts(tenantId: string, pos: PurchaseOrder[], channel: Channel = 'app'): Alert[] {
  return pos.filter((p) => ['approved', 'sent', 'partially_received', 'pending_approval'].includes(p.status)).map((p) => mk(tenantId, 'pending_po', `Pedido ${p.id} ${p.status}`, 'info', channel, { storeId: p.storeId }));
}

export interface Notifier { send(channel: Channel, to: string, message: string): void | Promise<void>; }
/** Em produção, Notifier usa BullMQ (apps/worker) p/ e-mail/WhatsApp/app. Aqui só contrato. */
