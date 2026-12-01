import { verifySignature } from '@orquestra/core';
import { PdvSaleEventSchema } from '@orquestra/schemas';
import { applyPdvSale, type PdvMapping } from '@orquestra/core';
import { getLedger } from '../../../../../lib/ledger';

export const dynamic = 'force-dynamic';

// POST /api/v1/webhooks/pdv — PDV/ERP em tempo real; baixa automática; idempotente; HMAC opcional (X-Orquestra-Signature).
// Mapeamento PDV↔SKU via header/config; aqui exemplo in-memory. NÃO substituir PDV.
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env['WEBHOOK_SECRET'];
  const sig = req.headers.get('x-orquestra-signature');
  // HMAC: se o segredo está configurado, a assinatura é OBRIGATÓRIA e válida (header ausente = rejeita).
  if (secret && (!sig || !verifySignature(raw, sig, secret))) return Response.json({ error: 'assinatura inválida' }, { status: 401 });

  let json: unknown; try { json = JSON.parse(raw); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const parsed = PdvSaleEventSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: 'validação', issues: parsed.error.issues }, { status: 422 });

  // TODO(mapeamento): carregar PdvMapping persistido por tenant. Exemplo: mapeia pdvCode==skuId.
  const mappings: PdvMapping[] = parsed.data.items.map((i) => ({ pdvCode: i.pdvCode, skuId: i.pdvCode }));
  const result = applyPdvSale(getLedger(), parsed.data, mappings, 'pdv-webhook', 'reject');
  return Response.json(result, { status: result.ok ? 200 : 207 });
}
