import { getLedger } from '../../../../lib/ledger';
export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  const u = new URL(req.url);
  const tenantId = u.searchParams.get('tenantId') ?? ''; const skuId = u.searchParams.get('skuId') ?? '';
  const storeId = u.searchParams.get('storeId') ?? ''; const warehouseId = u.searchParams.get('warehouseId') ?? '';
  if (!tenantId || !skuId || !storeId || !warehouseId) return Response.json({ error: 'tenantId, skuId, storeId, warehouseId obrigatórios' }, { status: 400 });
  const kardex = getLedger().kardexForSku(tenantId, skuId, storeId, warehouseId).map((k) => ({ ...k, baseQty: k.baseQty.toString(), signedQty: k.signedQty.toString(), runningBalance: k.runningBalance.toString() }));
  return Response.json({ kardex });
}
