import { getLedger } from '../../../../lib/ledger';

export const dynamic = 'force-dynamic';

// GET /api/v1/stock?tenantId&skuId&storeId&warehouseId — saldo atual/reservado/disponível/em trânsito/bloqueado.
export function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get('tenantId') ?? '';
  const skuId = url.searchParams.get('skuId') ?? '';
  const storeId = url.searchParams.get('storeId') ?? '';
  const warehouseId = url.searchParams.get('warehouseId') ?? '';
  if (!tenantId || !skuId || !storeId || !warehouseId) return Response.json({ error: 'tenantId, skuId, storeId, warehouseId obrigatórios' }, { status: 400 });
  const b = getLedger().balanceForSku(tenantId, skuId, storeId, warehouseId);
  return Response.json({
    key: b.key,
    atual: b.atual.toString(), reservado: b.reservado.toString(), disponivel: b.disponivel.toString(), emTransito: b.emTransito.toString(), bloqueado: b.bloqueado.toString(),
  });
}
