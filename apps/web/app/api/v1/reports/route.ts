import { shrinkage, cmv, revenue, marginPctFromTotals, toCsv } from '@orquestra/core';
import { getLedger } from '../../../../lib/ledger';
export const dynamic = 'force-dynamic';
// Relatórios + CSV. type=saldo|kardex|cmv|shrinkage|... ; saldo agregado da soma do ledger.
export function GET(req: Request) {
  const u = new URL(req.url); const tenantId = u.searchParams.get('tenantId') ?? ''; const type = u.searchParams.get('type') ?? 'shrinkage'; const format = u.searchParams.get('format') ?? 'json';
  const ledger = getLedger(); const ms = ledger.allMovements(tenantId);
  let payload: unknown;
  if (type === 'shrinkage') payload = shrinkage(ms);
  else if (type === 'cmv') { const c = cmv(ms, (m) => m.cost ?? 0); const r = revenue(ms, () => 0); payload = { cmv: c.toString(), marginPct: marginPctFromTotals(r.toString(), c.toString())?.toString() ?? null }; }
  else if (type === 'movements') payload = ms.map((m) => ({ ...m, qty: m.qty.toString(), baseQty: m.baseQty.toString(), packagingFactor: m.packagingFactor.toString(), cost: m.cost?.toString(), totalCost: m.totalCost?.toString() }));
  else payload = { note: `tipo '${type}' — use núcleo @orquestra/core/reports`, };
  if (format === 'csv' && Array.isArray(payload)) return new Response(toCsv(payload as Record<string, unknown>[]), { headers: { 'content-type': 'text/csv; charset=utf-8' } });
  return Response.json({ type, payload });
}
