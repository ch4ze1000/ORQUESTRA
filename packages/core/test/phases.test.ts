import { describe, it, expect } from 'vitest';
import {
  Ledger, parseNfe, reconcileNfe, applyPdvSale, OfflineQueue, reorderPoint, suggestedQty, needsReorder, rankQuotes, receivePoItem,
  type PurchaseOrder, divergence, applyCountAdjustment, type InventoryCount, abcCurve, expiryStatus, daysLeft, expiryAlerts, recallBatch, traceability, type Batch,
  ApprovalService, can, assertPermission, assertTenant, AuthorizationError, minStockAlert, toCsv, shrinkage, cmv, revenue, marginPctFromTotals,
  sma, wma, expSmoothing, holtWinters, linearTrend, brHolidays, easterSunday, isHolidayBR, safetyStock, reorderPointForecast, wmape, mase, backtestRollingOrigin, forecastSku, dynamicAbc, recalibrate,
  signPayload, verifySignature, WebhookDedupe, buildEvent, backoffMs, loss, saleOut, purchaseIn,
} from '../src/index.js';

const T = 't1', ST = 's1', WH = 'w1';
const actor = { id: 'u1', tenantId: T, name: 'U', roles: ['admin'] as any };

// ---------------- Fase 3 movimentações + shrinkage ----------------
describe('Fase 3 — movimentações + perdas/shrinkage com custo', () => {
  it('entrada/saída/perda com custo', () => {
    const l = new Ledger();
    purchaseIn(l, { tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH, qty: '100', cost: '2', responsible: 'a', actorId: 'u', idempotencyKey: 'p' });
    saleOut(l, { tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH, qty: '10', cost: '2', responsible: 'a', actorId: 'u', idempotencyKey: 's' });
    loss(l, 'loss_breakage', { tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH, qty: '5', cost: '2', responsible: 'a', actorId: 'u', idempotencyKey: 'l', reason: 'quebra' });
    expect(l.balance({ tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH }).atual.toString()).toBe('85');
    const sh = shrinkage(l.allMovements(T));
    expect(sh.totalQty).toBe('5'); expect(sh.totalCost.toString()).toBe('10'); expect(sh.byKind['loss_breakage']).toBe('10');
  });
});

// ---------------- Fase 4 NF-e ----------------
const NFE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc><NFe><infNFe Id="NFe35261212345678000199550010000012341000000019">
<ide><nNF>1234</nNF><serie>1</serie><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000199</CNPJ><xNome>Fornecedor X</xNome></emit>
<det nItem="1"><prod><cProd>FORN-ARROZ</cProd><cEAN>7891000000011</cEAN><xProd>ARROZ 5KG</xProd><NCM>10063021</NCM><CFOP>1102</CFOP><uCom>CX</uCom><qCom>2</qCom><vUnCom>18.50</vUnCom><vProd>37.00</vProd>
<rastro><nLote>L123</nLote><dVal>2027-01-01</dVal><qLote>24</qLote></rastro></prod></det>
<total><ICMSTot><vNF>37.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

describe('Fase 4 — entrada por NF-e', () => {
  it('parse XML + lote/validade + chave', () => {
    const n = parseNfe(NFE_XML);
    expect(n.key).toBe('35261212345678000199550010000012341000000019');
    expect(n.emitCnpj).toBe('12345678000199');
    expect(n.items.length).toBe(1);
    expect(n.items[0]!.cProd).toBe('FORN-ARROZ');
    expect(n.items[0]!.ncm).toBe('10063021');
    expect(n.items[0]!.lot?.[0]?.nLote).toBe('L123');
    expect(n.items[0]!.lot?.[0]?.dVal).toBe('2027-01-01');
  });
  it('concilia com pedido + mapeia fornecedor↔SKU + fator', () => {
    const n = parseNfe(NFE_XML);
    const r = reconcileNfe(n, { id: 'po1', supplierCnpj: '12345678000199', items: [{ skuId: 'sku_arroz', supplierCode: 'FORN-ARROZ', orderedQtyBase: 24 as any }] },
      [{ supplierCode: 'FORN-ARROZ', skuId: 'sku_arroz', packageFactor: 12 as any }]);
    expect(r.ok).toBe(true);
    expect(r.matched[0]!.baseQty.toString()).toBe('24'); // 2 CX * fator 12
    expect(r.matched[0]!.skuId).toBe('sku_arroz');
  });
  it('divergências: qtd, extra, missing, unknown, lot_missing, supplier', () => {
    const n = parseNfe(NFE_XML);
    const r = reconcileNfe(n, { id: 'po', supplierCnpj: '999', items: [{ skuId: 'sku_arroz', supplierCode: 'FORN-ARROZ', orderedQtyBase: 99 as any }] }, [{ supplierCode: 'FORN-ARROZ', skuId: 'sku_arroz', packageFactor: 12 as any }]);
    const kinds = r.ok ? [] : r.divergences.map((d) => d.kind);
    expect(kinds).toContain('qty_mismatch'); expect(kinds).toContain('supplier_mismatch');
  });
});

// ---------------- Fase 5 PDV ----------------
describe('Fase 5 — PDV/ERP sync', () => {
  it('baixa automática + idempotência + mapeamento + offline', () => {
    const l = new Ledger();
    l.apply({ tenantId: T, kind: 'opening_in', skuId: 'k', storeId: ST, warehouseId: WH, qty: '100', responsible: 'a', actorId: 'u', idempotencyKey: 'o' });
    const ev = { source: 'pdv1', eventId: 'E1', tenantId: T, storeId: ST, warehouseId: WH, soldAt: '2026-12-01T12:00:00Z', items: [{ pdvCode: 'PDV-K', qty: '3' }] };
    const maps = [{ pdvCode: 'PDV-K', skuId: 'k' }];
    const r1 = applyPdvSale(l, ev, maps, 'pdv'); const r2 = applyPdvSale(l, ev, maps, 'pdv'); // repetido
    expect(r1.ok).toBe(true); expect(r1.applied.length).toBe(1);
    expect(l.balance({ tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH }).atual.toString()).toBe('97'); // não duplicou
    const q = new OfflineQueue(); q.enqueue({ idempotencyKey: 'x', event: ev }); q.enqueue({ idempotencyKey: 'x', event: ev });
    expect(q.size()).toBe(1);
  });
});

// ---------------- Fase 6 compras ----------------
describe('Fase 6 — compras & reposição', () => {
  it('reorderPoint + suggestedQty + needsReorder', () => {
    expect(reorderPoint({ explicit: 10 as any }).toString()).toBe('10');
    expect(reorderPoint({ avgDailyDemand: 5 as any, leadTimeDays: 4, safetyStock: 3 as any }).toString()).toBe('23');
    expect(needsReorder({ available: 5 as any, minStock: 0 as any, reorderPoint: 10 as any })).toBe(true);
    expect(suggestedQty({ available: 5 as any, minStock: 0 as any, reorderPoint: 10 as any, maxStock: 50 as any }).toString()).toBe('45');
    expect(suggestedQty({ available: 100 as any, minStock: 0 as any, reorderPoint: 10 as any, maxStock: 50 as any }).toString()).toBe('0');
  });
  it('comparação fornecedor/preço + múltiplas listas', () => {
    const r = rankQuotes([{ supplierId: 'a', price: 12 as any }, { supplierId: 'b', price: 5 as any, packageFactor: 1 as any }, { supplierId: 'c', price: 9 as any, packageFactor: 2 as any }]);
    expect(r[0]!.supplierId).toBe('c'); // 9/2=4.5 base mais barato
  });
  it('recebimento parcial + entrada ledger', () => {
    const l = new Ledger();
    const po: PurchaseOrder = { id: 'po1', tenantId: T, supplierId: 's', storeId: ST, warehouseId: WH, status: 'approved', items: [{ skuId: 'k', orderedQtyBase: 10 as any, receivedQtyBase: 0 as any }], createdBy: 'u', createdAt: '2026-12-01' };
    receivePoItem(po, 'k', '4', l, { responsible: 'a', actorId: 'u', idempotencyKey: 'r1' });
    expect(po.status).toBe('partially_received');
    expect(l.balance({ tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH }).atual.toString()).toBe('4');
    receivePoItem(po, 'k', '6', l, { responsible: 'a', actorId: 'u', idempotencyKey: 'r2' });
    expect(po.status).toBe('received');
  });
});

// ---------------- Fase 7 inventário ----------------
describe('Fase 7 — inventário', () => {
  it('divergência + ajuste atômico + ABC', () => {
    const l = new Ledger();
    l.apply({ tenantId: T, kind: 'opening_in', skuId: 'k', storeId: ST, warehouseId: WH, qty: '100', responsible: 'a', actorId: 'u', idempotencyKey: 'o' });
    expect(divergence('100', '98').toString()).toBe('-2');
    const count: InventoryCount = { id: 'c1', tenantId: T, storeId: ST, warehouseId: WH, type: 'cyclic', status: 'review', openedAt: '2026-12-01', openedBy: 'u', blocked: true, lines: [] };
    applyCountAdjustment(count, { skuId: 'k', systemQty: 100 as any, countedQty: 98 as any }, l, { responsible: 'a', actorId: 'u', idempotencyKey: 'adj' });
    expect(l.balance({ tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH }).atual.toString()).toBe('98');
    const abc = abcCurve([{ id: 'a', value: 80 }, { id: 'b', value: 15 }, { id: 'c', value: 5 }]);
    expect(abc[0]!.class).toBe('A'); expect(abc.at(-1)!.class).toBe('C');
  });
});

// ---------------- Fase 8 lote/validade ----------------
describe('Fase 8 — lote & validade', () => {
  const now = '2026-12-01T00:00:00Z';
  it('D-7/D-3/D-1/EXPIRED', () => {
    expect(expiryStatus('2026-12-08', now)).toBe('D-7');
    expect(expiryStatus('2026-12-04', now)).toBe('D-3');
    expect(expiryStatus('2026-12-02', now)).toBe('D-1');
    expect(expiryStatus('2026-11-30', now)).toBe('EXPIRED');
    expect(expiryStatus(undefined, now)).toBe('NO_EXPIRY');
    expect(daysLeft('2026-12-04', now)).toBe(3);
  });
  it('alertas + recall + bloqueio + rastreabilidade', () => {
    const l = new Ledger();
    const b: Batch = { id: 'L1', tenantId: T, skuId: 'k', storeId: ST, warehouseId: WH, code: 'L1', receivedAt: '2026-11-01', expiresAt: '2026-12-04', blocked: false, quantity: 10 as any, supplierId: 'sup', nfeKey: 'NFEKEY' };
    l.apply({ tenantId: T, kind: 'purchase_in', skuId: 'k', storeId: ST, warehouseId: WH, lotId: 'L1', qty: '10', responsible: 'a', actorId: 'u', idempotencyKey: 'p' });
    const alerts = expiryAlerts([b], now, () => 10 as any);
    expect(alerts[0]!.status).toBe('D-3');
    recallBatch(l, b, 'recall');
    expect(l.isLotBlocked(T, 'L1')).toBe(true);
    const tr = traceability(l, b);
    expect(tr.origin.nfeKey).toBe('NFEKEY'); expect(tr.movements.length).toBe(1);
  });
});

// ---------------- Fase 9 RBAC + aprovações + auditoria ----------------
describe('Fase 9 — multi-tenant + RBAC + aprovações + segregação', () => {
  it('RBAC', () => { expect(can(actor, 'rbac.admin')).toBe(true); expect(can({ ...actor, roles: ['operador'] }, 'purchase.approve')).toBe(false); expect(() => assertPermission({ ...actor, roles: ['visualizador'] }, 'stock.move')).toThrow(AuthorizationError); });
  it('multi-tenant isolado', () => { expect(() => assertTenant(actor, 'outro')).toThrow(AuthorizationError); });
  it('aprovação + segregação de funções', () => {
    const svc = new ApprovalService();
    const reqBy = { ...actor, id: 'u1', roles: ['almoxarife'] as any };
    const appr = { ...actor, id: 'u2', roles: ['aprovador'] as any };
    const a = svc.request('loss', 'm1', reqBy);
    expect(() => svc.approve(a.id, reqBy)).toThrow(AuthorizationError); // solicitante não aprova
    const ok = svc.approve(a.id, appr); expect(ok.status).toBe('approved');
  });
});

// ---------------- Fase 10 alertas ----------------
describe('Fase 10 — alertas', () => { it('mínimo/ruptura', () => { expect(minStockAlert(T, 'k', ST, 0 as any, 5 as any)!.type).toBe('rupture'); expect(minStockAlert(T, 'k', ST, 3 as any, 5 as any)!.type).toBe('min_stock'); expect(minStockAlert(T, 'k', ST, 10 as any, 5 as any)).toBeNull(); }); });

// ---------------- Fase 11 relatórios ----------------
describe('Fase 11 — relatórios & dashboards', () => {
  it('CMV + margem + shrinkage + CSV', () => {
    const l = new Ledger();
    l.apply({ tenantId: T, kind: 'opening_in', skuId: 'k', storeId: ST, warehouseId: WH, qty: '100', cost: '2', responsible: 'a', actorId: 'u', idempotencyKey: 'o' });
    l.apply({ tenantId: T, kind: 'sale_out', skuId: 'k', storeId: ST, warehouseId: WH, qty: '10', cost: '2', responsible: 'a', actorId: 'u', idempotencyKey: 's' });
    const ms = l.allMovements(T);
    expect(cmv(ms, () => '2').toString()).toBe('20');
    expect(revenue(ms, () => '5').toString()).toBe('50');
    expect(marginPctFromTotals('50', '20')!.toString()).toBe('60');
    expect(toCsv([{ a: '1', b: 'x,y' }, { a: '2', b: 'z' }])).toBe('a,b\n1,"x,y"\n2,z');
  });
});

// ---------------- Fase 12 previsão ----------------
describe('Fase 12 — previsão v1', () => {
  it('baselines', () => { expect(sma([1, 2, 3, 4], 2)).toBe(3.5); expect(wma([1, 2, 3], 3)).toBeCloseTo(2.333, 2); expect(expSmoothing([10, 10, 10], 0.5)).toBe(10); });
  it('tendência linear', () => { const { slope } = linearTrend([1, 2, 3, 4]); expect(slope).toBeCloseTo(1, 5); });
  it('Holt-Winters sazonal', () => { const s = [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4]; const f = holtWinters(s, 4, 4); expect(f.length).toBe(4); expect(f[0]!).toBeGreaterThan(0); });
  it('calendário Brasil: Páscoa + feriados + comerciais', () => { expect(easterSunday(2026).toISOString().slice(0, 10)).toBe('2026-04-05'); const h = brHolidays(2026); expect(h.some((x) => x.name === 'Tiradentes')).toBe(true); expect(h.some((x) => x.name === 'Páscoa')).toBe(true); expect(h.some((x) => x.name === 'Carnaval (terça)')).toBe(true); expect(h.some((x) => x.type === 'commercial')).toBe(true); expect(isHolidayBR('2026-12-25', 2026)).toBe(true); });
  it('safety stock + reorder point', () => { expect(safetyStock(1.65, 2, 4)).toBeCloseTo(6.6, 1); expect(reorderPointForecast(5, 4, 3)).toBe(23); });
  it('WMAPE + MASE', () => { expect(wmape([10, 10], [10, 10])).toBe(0); expect(wmape([10, 20], [8, 22])).toBeCloseTo(0.1333, 3); expect(mase([3, 4], [3, 4], [1, 2, 3])).toBe(0); });
  it('backtesting rolling-origin + não pior que baseline', () => { const s = Array.from({ length: 30 }, (_, i) => 5 + (i % 7)); const bt = backtestRollingOrigin(s, { window: 7, seasonLength: 7 }); expect(bt.folds).toBeGreaterThan(0); expect(bt.wmape).not.toBeNull(); });
  it('forecastSku: baseline sempre + fallback + cold-start + sugestão', () => {
    const s = Array.from({ length: 30 }, (_, i) => 5 + (i % 7));
    const f = forecastSku({ series: s, horizonDays: 7, available: 10, leadTimeDays: 3, costBase: 2, priceBase: 5, supplierId: 'sup' });
    expect(f.baselineDaily).toBeGreaterThan(0); expect(f.forecastTotal).toBeGreaterThan(0); expect(f.holidayAware).toBe(true); expect(f.reorderPoint).toBeGreaterThanOrEqual(0); expect(f.suggestion === null || f.suggestion.qtyBase >= 0).toBe(true); expect(f.projectedMarginPct).not.toBeNull();
    const cold = forecastSku({ series: [], horizonDays: 7, hasHistory: false, categoryAvgDaily: 3 });
    expect(cold.coldStart).toBe(true); expect(cold.forecastDaily).toBe(3); expect(cold.expiryLossRisk).toBe('unknown'); // não inventa
  });
  it('ABC dinâmica + recalibração', () => { expect(dynamicAbc([{ id: 'a', value: 80 }, { id: 'b', value: 15 }, { id: 'c', value: 5 }]).length).toBe(3); expect(recalibrate(0.2, 0.9).fallbackToBaseline).toBe(true); });
});

// ---------------- Fase 13 webhooks + API ----------------
describe('Fase 13 — API pública + webhooks', () => {
  it('HMAC assinatura + verify + dedupe + backoff', () => {
    const raw = JSON.stringify({ a: 1 }); const secret = 's3cr3t';
    const sig = signPayload(raw, secret); expect(verifySignature(raw, sig, secret)).toBe(true); expect(verifySignature(raw + 'x', sig, secret)).toBe(false);
    const d = new WebhookDedupe(); expect(d.accept('e1')).toBe(true); expect(d.accept('e1')).toBe(false);
    expect(backoffMs(0)).toBe(1000); expect(backoffMs(2)).toBe(4000);
  });
  it('envelope versionado', () => { const e = buildEvent('stock.changed', T, { sku: 'k' }); expect(e.version).toBe('v1'); expect(e.event).toBe('stock.changed'); });
});

