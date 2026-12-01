import { describe, it, expect } from 'vitest';
import { Ledger, InsufficientStockError, expireBatch, type Batch, type Movement } from '../src/index.js';

const T = 'tenant1', SKU = 'sku1', ST = 'store1', WH = 'wh1';
const ctx = { tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH, responsible: 'qa', actorId: 'u1' };

function seedLot(ledger: Ledger, qty = '10', lotId = 'L1', tenantId = T) {
  ledger.apply({ tenantId, kind: 'purchase_in', skuId: SKU, storeId: ST, warehouseId: WH, lotId, qty, responsible: 'qa', actorId: 'u1', idempotencyKey: `seed-${tenantId}-${lotId}` });
}

// ---------- Bug A: expireBatch perda por validade funciona (era sempre lançado) ----------
describe('QA fix: expireBatch', () => {
  it('registra loss_expired ANTES de bloquear; sai do estoque e bloqueia lote', () => {
    const l = new Ledger();
    seedLot(l, '10', 'L1');
    const batch: Batch = { id: 'L1', tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH, code: 'L1', receivedAt: '2026-11-01', expiresAt: '2026-11-30', blocked: false, quantity: 10 as any };
    expireBatch(l, batch, 4, { responsible: 'qa', actorId: 'u1', idempotencyKey: 'exp1' });
    const b = l.balance({ ...ctx, lotId: 'L1' });
    expect(b.atual.toString()).toBe('6'); // 10 - 4 perda
    expect(l.isLotBlocked(T, 'L1')).toBe(true);
    // lote bloqueado não sai mais
    expect(() => l.apply({ ...ctx, kind: 'sale_out', qty: '1', lotId: 'L1', idempotencyKey: 's' })).toThrow(InsufficientStockError);
  });

  it('não bloqueia o lote se a perda falhar', () => {
    const l = new Ledger();
    seedLot(l, '3', 'L1');
    const batch: Batch = { id: 'L1', tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH, code: 'L1', receivedAt: '2026-11-01', blocked: false, quantity: 3 as any };
    expect(() => expireBatch(l, batch, 99, { responsible: 'qa', actorId: 'u1', idempotencyKey: 'exp' })).toThrow(InsufficientStockError);
    expect(l.isLotBlocked(T, 'L1')).toBe(false); // não bloqueou
    expect(l.balance({ ...ctx, lotId: 'L1' }).atual.toString()).toBe('3');
  });
});

// ---------- Bug B: allowNegative NÃO contorna lote bloqueado ----------
describe('QA fix: lote bloqueado não pode sair, nem com allowNegative', () => {
  it('sale_out em lote bloqueado lança mesmo com allowNegative=true', () => {
    const l = new Ledger();
    seedLot(l, '10', 'L1');
    l.setLotBlocked(T, 'L1', true);
    expect(() => l.apply({ ...ctx, kind: 'sale_out', qty: '1', lotId: 'L1', idempotencyKey: 's', allowNegative: true })).toThrow(InsufficientStockError);
    expect(l.balance({ ...ctx, lotId: 'L1' }).atual.toString()).toBe('10');
  });

  it('allowNegative continua valendo para saldo negativo em lote NÃO bloqueado', () => {
    const l = new Ledger(); seedLot(l, '10', 'L1');
    l.apply({ ...ctx, kind: 'adjust_out', qty: '15', lotId: 'L1', idempotencyKey: 'a', allowNegative: true, reason: 'inventário' });
    expect(l.balance({ ...ctx, lotId: 'L1' }).atual.toString()).toBe('-5');
  });
});

// ---------- Bug C: bloqueio de lote multi-tenant ----------
describe('QA fix: lote bloqueado não cruza tenant', () => {
  it('tenant A bloqueia L1; tenant B com lote L1 não afetado', () => {
    const l = new Ledger();
    seedLot(l, '10', 'L1', 'tenantA');
    seedLot(l, '10', 'L1', 'tenantB');
    l.setLotBlocked('tenantA', 'L1', true);
    expect(l.isLotBlocked('tenantA', 'L1')).toBe(true);
    expect(l.isLotBlocked('tenantB', 'L1')).toBe(false);
    expect(l.balance({ tenantId: 'tenantB', skuId: SKU, storeId: ST, warehouseId: WH, lotId: 'L1' }).bloqueado.toString()).toBe('0');
    // tenantB pode sacar; tenantA não
    l.apply({ tenantId: 'tenantB', kind: 'sale_out', skuId: SKU, storeId: ST, warehouseId: WH, lotId: 'L1', qty: '1', responsible: 'qa', actorId: 'u1', idempotencyKey: 'b' });
    expect(() => l.apply({ tenantId: 'tenantA', kind: 'sale_out', skuId: SKU, storeId: ST, warehouseId: WH, lotId: 'L1', qty: '1', responsible: 'qa', actorId: 'u1', idempotencyKey: 'a' })).toThrow(InsufficientStockError);
  });
});

// ---------- Bug F: atomicidade restaura idempotência ----------
describe('QA fix: rollback atômico restaura mapa de idempotência', () => {
  it('falha após set de idempotência não envenena chave', () => {
    const l = new Ledger(); seedLot(l, '100', null as any); // sem lote
    const auditAny = l.audit as any;
    const originalRecord = auditAny.record.bind(auditAny);
    auditAny.record = () => { throw new Error('audit down'); };
    expect(() => l.apply({ ...ctx, kind: 'purchase_in', qty: '5', idempotencyKey: 'K' })).toThrow('audit down');
    auditAny.record = originalRecord;
    const len = l.allMovements(T).length;
    // chave 'K' NÃO ficou presa; retry funciona
    const mov = l.apply({ ...ctx, kind: 'purchase_in', qty: '5', idempotencyKey: 'K' });
    expect(mov.id).toBeTruthy();
    expect(l.allMovements(T).length).toBe(len + 1);
    expect(l.reconcile(T).ok).toBe(true);
  });
});

// ---------- Bug G: transfer_in não pode exceder em-trânsito / não inflar saldo ----------
describe('QA fix: transferência em trânsito conserva saldo', () => {
  it('confirmTransfer não pode receber mais que o pendente', () => {
    const l = new Ledger();
    l.apply({ ...ctx, kind: 'purchase_in', qty: '10', responsible: 'qa', actorId: 'u1', idempotencyKey: 'p' });
    const totalBefore = l.balanceForSku(T, SKU, ST, WH).atual.toString();
    const { transferId } = l.transferOut({ tenantId: T, skuId: SKU, fromStoreId: ST, fromWarehouseId: WH, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '10', responsible: 'qa', actorId: 'u1', idempotencyKey: 'tr' });
    expect(() => l.confirmTransfer({ tenantId: T, transferId, skuId: SKU, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '11', responsible: 'qa', actorId: 'u1', idempotencyKey: 'tr-in' })).toThrow(InsufficientStockError);
    // em trânsito intacto; nada inflado
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').emTransito.toString()).toBe('10');
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').atual.toString()).toBe('0');
    // recebimento parcial reduz pendente; receber o resto conserva total
    l.confirmTransfer({ tenantId: T, transferId, skuId: SKU, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '4', responsible: 'qa', actorId: 'u1', idempotencyKey: 'tr-in-1' });
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').emTransito.toString()).toBe('6');
    l.confirmTransfer({ tenantId: T, transferId, skuId: SKU, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '6', responsible: 'qa', actorId: 'u1', idempotencyKey: 'tr-in-2' });
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').emTransito.toString()).toBe('0');
    // conservação: total atual em store1 + store2 == antes
    const s1 = l.balanceForSku(T, SKU, ST, WH).atual;
    const s2 = l.balanceForSku(T, SKU, 'store2', 'wh2').atual;
    expect(s1.plus(s2).toString()).toBe(totalBefore);
  });

  it('transfer_in sem transfer_out correspondente é rejeitado', () => {
    const l = new Ledger();
    expect(() => l.apply({ ...ctx, kind: 'transfer_in', qty: '5', responsible: 'qa', actorId: 'u1', idempotencyKey: 'x' })).toThrow(InsufficientStockError);
    expect(l.balance({ ...ctx }).atual.toString()).toBe('0');
  });
});

// ---------- Bug E: reconcile é verificação real, não check vazio ----------
describe('QA fix: reconcile verifica invariantes', () => {
  it('ok=true em ledger balanceado; saldo==soma; inclui multi-tenant', () => {
    const l = new Ledger();
    seedLot(l, '10', 'L1', 'tenantA');
    l.apply({ tenantId: 'tenantA', kind: 'sale_out', skuId: SKU, storeId: ST, warehouseId: WH, lotId: 'L1', qty: '3', responsible: 'qa', actorId: 'u1', idempotencyKey: 's' });
    seedLot(l, '7', 'L1', 'tenantB');
    const r = l.reconcile('tenantA');
    expect(r.ok).toBe(true);
    expect(r.mismatches).toEqual([]);
    expect(l.reconcile('tenantB').ok).toBe(true);
    // saldo == soma
    const b = l.balance({ tenantId: 'tenantA', skuId: SKU, storeId: ST, warehouseId: WH, lotId: 'L1' });
    expect(b.atual.toString()).toBe('7');
  });

  it('saldo negativo COM override auditado não é mismatch', () => {
    const l = new Ledger(); seedLot(l, '5', 'L1');
    l.apply({ ...ctx, kind: 'adjust_out', qty: '8', lotId: 'L1', idempotencyKey: 'a', allowNegative: true, reason: 'inventário' });
    const r = l.reconcile(T);
    expect(r.ok).toBe(true);
    expect(l.balance({ ...ctx, lotId: 'L1' }).atual.toString()).toBe('-3');
  });
});

// ---------- Bug H: previsão fallback baseline verificado de verdade (não baseline-vs-baseline) ----------
describe('QA fix: forecast fallback baseline', () => {
  it('baseline sempre presente; sazonal só vence se NÃO pior que baseline no backtest', async () => {
    const { forecastSku } = await import('../src/forecast.js');
    // sazonal limpo -> holt_winters_additive
    const seasonal = Array.from({ length: 40 }, (_, i) => 5 + (i % 7));
    const f1 = forecastSku({ series: seasonal, horizonDays: 7 });
    expect(f1.baselineDaily).toBeGreaterThan(0); // baseline sempre
    expect(f1.method).toBe('holt_winters_additive');
    expect(f1.fallbackToBaseline).toBe(false);
    expect(f1.quality.notWorseThanBaseline).toBe(true);
    // ruído (HW pior que baseline) -> fallback baseline
    const noisy = [12,10,18,14,15,14,10,3,1,5,6,20,14,13,7,5,2,18,17,17,9,6,17,1,15,19,16,2,7,13,1,5,10,15,5,10,0,12,11,13];
    const f2 = forecastSku({ series: noisy, horizonDays: 7 });
    expect(f2.baselineDaily).toBeGreaterThan(0);
    expect(f2.method).toBe('baseline_sma_fallback');
    expect(f2.fallbackToBaseline).toBe(true);
    expect(f2.quality.notWorseThanBaseline).toBe(false);
    // cold-start sem histórico -> baseline/categoria + não inventa risco de validade
    const cold = forecastSku({ series: [], horizonDays: 7, hasHistory: false, categoryAvgDaily: 3 });
    expect(cold.coldStart).toBe(true);
    expect(cold.forecastDaily).toBe(3);
    expect(cold.expiryLossRisk).toBe('unknown');
  });
});

// ---------- Movement exposto sem mutação interna ----------
describe('QA: append-only exposto como cópia', () => {
  it('allMovements retorna cópias', () => {
    const l = new Ledger(); seedLot(l, '10', 'L1');
    const list: Movement[] = l.allMovements(T);
    list[0]!.baseQty = 999 as any;
    expect(l.balance({ ...ctx, lotId: 'L1' }).atual.toString()).toBe('10');
    expect(l.reconcile(T).ok).toBe(true);
  });
});
