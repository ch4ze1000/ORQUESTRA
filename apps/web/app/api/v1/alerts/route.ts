import { minStockAlert, D } from '@orquestra/core';
import { getLedger } from '../../../../lib/ledger';
export const dynamic = 'force-dynamic';
// Alertas: mínimo/ruptura a partir do saldo in-memory + minStock. Entrega e-mail/WhatsApp/app = worker (pendência).
export function GET(req: Request) {
  const u = new URL(req.url); const tenantId = u.searchParams.get('tenantId') ?? ''; const minStock = D(u.searchParams.get('minStock') ?? '0');
  const storeId = u.searchParams.get('storeId') ?? ''; const warehouseId = u.searchParams.get('warehouseId') ?? '';
  const ledger = getLedger();
  // varre SKUs com movimento
  const keys = new Set<string>(); for (const m of ledger.allMovements(tenantId)) keys.add(`${m.skuId}|${m.storeId}|${m.warehouseId}`);
  const alerts: unknown[] = [];
  for (const ks of keys) { const [skuId, st, w] = ks.split('|'); const b = ledger.balanceForSku(tenantId, skuId!, st!, w!); const a = minStockAlert(tenantId, skuId!, st!, b.disponivel, minStock); if (a) alerts.push(a); }
  return Response.json({ alerts });
}
