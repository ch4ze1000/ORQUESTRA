import { parseNfe } from '@orquestra/core';
export const dynamic = 'force-dynamic';
// NF-e CAPTURA (não emissão). Não inventa NCM/CFOP/CEST/origem.
export async function POST(req: Request) {
  let json: { xml?: string }; try { json = await req.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  if (!json.xml || typeof json.xml !== 'string') return Response.json({ error: 'xml obrigatório' }, { status: 422 });
  try {
    const nfe = parseNfe(json.xml);
    const items = nfe.items.map((i) => ({ ...i, qCom: i.qCom.toString(), vUnCom: i.vUnCom.toString(), vProd: i.vProd.toString(), lot: i.lot?.map((l) => ({ ...l, qLote: l.qLote?.toString() })) }));
    return Response.json({ nfe: { ...nfe, items, totalVNF: nfe.totalVNF?.toString() }, note: 'captura; não emissão; conciliação via núcleo reconcileNfe' });
  } catch (e) { return Response.json({ error: (e as Error).message }, { status: 422 }); }
}
