import { D, type Money, type Qty } from './money.js';

// ================= NF-e de ENTRADA (Fase 4) =================
// Importar XML NF-e; conferir com pedido; baixar; conciliar divergências; mapear fornecedor↔SKU;
// fator de conversão; lote/validade da nota; apoio SPED/tributos. CAPTURA, não emissão fiscal.
// Não inventar fato fiscal. XML parser mínimo sem dependência externa.

export interface NfeItem {
  nItem: number;
  cProd: string; // código fornecedor
  cEAN?: string;
  xProd: string;
  ncm?: string; cfop?: string; cest?: string;
  uCom: string; // unidade comercial
  qCom: Qty; // quantidade comercial
  vUnCom: Money; vProd: Money;
  lot?: { nLote: string; dVal?: string; qLote?: Qty; dFab?: string }[]; // rastro (lote/validade)
}

export interface Nfe {
  key?: string; // chave de acesso 44 dígitos
  nNF?: string; serie?: string;
  emitCnpj?: string; emitName?: string;
  dhEmi?: string;
  totalVNF?: Money;
  items: NfeItem[];
}

function tag(xml: string, name: string): string | undefined {
  const re = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i');
  const m = re.exec(xml);
  return m ? decodeXml((m[1] ?? '').trim()) : undefined;
}
function tagAll(xml: string, name: string): string[] {
  const re = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(m[1] ?? '');
  return out;
}
function blockAll(xml: string, name: string): string[] { return tagAll(xml, name); }
function decodeXml(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
const dec = (s: string | undefined, dflt = '0') => D(s ?? dflt);

/** Parser mínimo de XML NF-e (procNFe/NFe). */
export function parseNfe(xml: string): Nfe {
  const infNFe = tag(xml, 'infNFe') ?? xml;
  const key = /Id="NFe(\d{44})"/i.exec(xml)?.[1] ?? tag(xml, 'chNFe');
  const ide = tag(infNFe, 'ide') ?? '';
  const emit = tag(infNFe, 'emit') ?? '';
  const total = tag(infNFe, 'total') ?? '';
  const icmsTot = tag(total, 'ICMSTot') ?? total;

  const items: NfeItem[] = blockAll(infNFe, 'det').map((det) => {
    const prod = tag(det, 'prod') ?? '';
    const rastro = blockAll(prod, 'rastro').map((r) => ({
      nLote: tag(r, 'nLote') ?? '',
      ...(tag(r, 'dVal') ? { dVal: tag(r, 'dVal') } : {}),
      ...(tag(r, 'qLote') ? { qLote: dec(tag(r, 'qLote')) } : {}),
      ...(tag(r, 'dFab') ? { dFab: tag(r, 'dFab') } : {}),
    }));
    const ean = tag(prod, 'cEAN');
    return {
      nItem: Number(tag(det, 'nItem') ?? '0'),
      cProd: tag(prod, 'cProd') ?? '',
      ...(ean && ean !== 'SEM GTIN' ? { cEAN: ean } : {}),
      xProd: tag(prod, 'xProd') ?? '',
      ...(tag(prod, 'NCM') ? { ncm: tag(prod, 'NCM') } : {}),
      ...(tag(prod, 'CFOP') ? { cfop: tag(prod, 'CFOP') } : {}),
      ...(tag(prod, 'CEST') ? { cest: tag(prod, 'CEST') } : {}),
      uCom: tag(prod, 'uCom') ?? 'un',
      qCom: dec(tag(prod, 'qCom')),
      vUnCom: dec(tag(prod, 'vUnCom')),
      vProd: dec(tag(prod, 'vProd')),
      ...(rastro.length ? { lot: rastro } : {}),
    };
  });

  return {
    ...(key ? { key } : {}),
    ...(tag(ide, 'nNF') ? { nNF: tag(ide, 'nNF') } : {}),
    ...(tag(ide, 'serie') ? { serie: tag(ide, 'serie') } : {}),
    ...(tag(emit, 'CNPJ') ? { emitCnpj: tag(emit, 'CNPJ') } : {}),
    ...(tag(emit, 'xNome') ? { emitName: tag(emit, 'xNome') } : {}),
    ...(tag(ide, 'dhEmi') ? { dhEmi: tag(ide, 'dhEmi') } : {}),
    ...(tag(icmsTot, 'vNF') ? { totalVNF: dec(tag(icmsTot, 'vNF')) } : {}),
    items,
  };
}

// ---- Conciliação com pedido de compra ----
export interface PurchaseOrderItemRef { skuId: string; supplierCode?: string; ean?: string; orderedQtyBase: Qty; expectedPriceBase?: Money; }
export interface PurchaseOrderRef { id: string; supplierCnpj?: string; items: PurchaseOrderItemRef[]; }

export interface SkuMapping { supplierCode?: string; ean?: string; skuId: string; packageFactor: Qty; } // fornecedor↔SKU + fator

export type DivergenceKind = 'unknown_product' | 'qty_mismatch' | 'price_mismatch' | 'extra_item' | 'missing_item' | 'lot_missing' | 'supplier_mismatch';
export interface Divergence { kind: DivergenceKind; message: string; nItem?: number; skuId?: string; expected?: string; actual?: string; }

export interface ReconciliationResult { ok: boolean; divergences: Divergence[]; matched: { nItem: number; skuId: string; baseQty: Qty; supplierCode?: string }[]; }

/** Concilia itens da NF-e com pedido + mapeamento. fator de conversão aplicado. */
export function reconcileNfe(nfe: Nfe, po: PurchaseOrderRef | undefined, mappings: SkuMapping[]): ReconciliationResult {
  const divergences: Divergence[] = [];
  const matched: ReconciliationResult['matched'] = [];

  if (po && po.supplierCnpj && nfe.emitCnpj && po.supplierCnpj.replace(/\D/g, '') !== nfe.emitCnpj.replace(/\D/g, '')) {
    divergences.push({ kind: 'supplier_mismatch', message: `CNPJ emitente ${nfe.emitCnpj} != fornecedor do pedido ${po.supplierCnpj}` });
  }

  const matchedSkus = new Set<string>();
  for (const it of nfe.items) {
    const map = mappings.find((m) => (m.supplierCode && m.supplierCode === it.cProd) || (m.ean && it.cEAN && m.ean === it.cEAN));
    if (!map) { divergences.push({ kind: 'unknown_product', message: `produto não mapeado: ${it.cProd} ${it.xProd}`, nItem: it.nItem }); continue; }
    const baseQty = it.qCom.times(map.packageFactor);
    matched.push({ nItem: it.nItem, skuId: map.skuId, baseQty, ...(it.cProd ? { supplierCode: it.cProd } : {}) });
    matchedSkus.add(map.skuId);

    const poItem = po?.items.find((p) => p.skuId === map.skuId || (p.supplierCode && p.supplierCode === it.cProd) || (p.ean && it.cEAN && p.ean === it.cEAN));
    if (po && !poItem) { divergences.push({ kind: 'extra_item', message: `item não consta no pedido: ${it.xProd}`, nItem: it.nItem, skuId: map.skuId }); }
    else if (poItem) {
      if (!baseQty.equals(poItem.orderedQtyBase)) divergences.push({ kind: 'qty_mismatch', message: `qtd ${baseQty.toString()} != pedido ${poItem.orderedQtyBase.toString()}`, nItem: it.nItem, skuId: map.skuId, expected: poItem.orderedQtyBase.toString(), actual: baseQty.toString() });
      if (poItem.expectedPriceBase && !it.vUnCom.div(map.packageFactor).equals(poItem.expectedPriceBase)) divergences.push({ kind: 'price_mismatch', message: `preço ${it.vUnCom.toString()} != esperado ${poItem.expectedPriceBase.toString()}`, nItem: it.nItem, skuId: map.skuId });
    }
    // lote/validade da nota
    if (!it.lot || it.lot.length === 0) divergences.push({ kind: 'lot_missing', message: `sem lote/validade na nota (rastreabilidade)`, nItem: it.nItem, skuId: map.skuId });
  }

  if (po) for (const p of po.items) { if (!matchedSkus.has(p.skuId)) divergences.push({ kind: 'missing_item', message: `item do pedido ausente na nota: ${p.skuId}`, skuId: p.skuId }); }

  return { ok: divergences.length === 0, divergences, matched };
}
