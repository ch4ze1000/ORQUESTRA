import { describe, it, expect } from 'vitest';
import { Ledger, InsufficientStockError, type Batch } from '../src/index.js';

const T = 'tenant1', SKU = 'sku1', ST = 'store1', WH = 'wh1';
const ctx = { tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH, responsible: 'tester', actorId: 'u1' };

function seed(ledger: Ledger, qty = '100', key = 'seed') {
  ledger.apply({ ...ctx, kind: 'opening_in', qty, idempotencyKey: key, cost: '2' });
}

describe('Ledger append-only + invariantes', () => {
  it('saldo == soma do ledger; kardex running', () => {
    const l = new Ledger(); seed(l, '100');
    l.apply({ ...ctx, kind: 'sale_out', qty: '30', idempotencyKey: 's1', cost: '2' });
    expect(l.balance({ ...ctx }).atual.toString()).toBe('70');
    const k = l.kardex({ ...ctx });
    expect(k.at(-1)!.runningBalance.toString()).toBe('70');
    expect(l.allMovements(T).length).toBe(2);
  });

  it('nunca saldo negativo indevido + atomicidade (rollback)', () => {
    const l = new Ledger(); seed(l, '10');
    const before = l.allMovements(T).length;
    expect(() => l.apply({ ...ctx, kind: 'sale_out', qty: '11', idempotencyKey: 'x' })).toThrow(InsufficientStockError);
    expect(l.allMovements(T).length).toBe(before); // rollback atômico
    expect(l.balance({ ...ctx }).atual.toString()).toBe('10');
  });

  it('override explícito allowNegative (com auditoria) é o único caminho p/ negativo', () => {
    const l = new Ledger(); seed(l, '10');
    l.apply({ ...ctx, kind: 'adjust_out', qty: '15', idempotencyKey: 'x', allowNegative: true, reason: 'inventário' });
    expect(l.balance({ ...ctx }).atual.toString()).toBe('-5');
    expect(l.audit.all(T).some((e) => (e.meta as any)?.allowNegativeOverride)).toBe(true);
  });

  it('idempotência: mesma chave não duplica', () => {
    const l = new Ledger();
    const a = l.apply({ ...ctx, kind: 'purchase_in', qty: '5', idempotencyKey: 'K' });
    const b = l.apply({ ...ctx, kind: 'purchase_in', qty: '5', idempotencyKey: 'K' });
    expect(a.id).toBe(b.id);
    expect(l.allMovements(T).length).toBe(1);
    expect(l.balance({ ...ctx }).atual.toString()).toBe('5');
  });

  it('idempotencyKey é obrigatória', () => { const l = new Ledger(); expect(() => l.apply({ ...ctx, kind: 'opening_in', qty: '1', idempotencyKey: '' })).toThrow(); });

  it('fator de conversão de embalagem (master→fardo→un)', () => {
    const l = new Ledger();
    l.apply({ ...ctx, kind: 'purchase_in', qty: '2', unit: 'cx', packagingFactor: '12', idempotencyKey: 'p' }); // 2 caixas de 12
    expect(l.balance({ ...ctx }).atual.toString()).toBe('24');
  });
});

describe('reservas + disponível + em trânsito + bloqueado', () => {
  it('reserva reduz disponível sem baixar atual; commit atômico', () => {
    const l = new Ledger(); seed(l, '100');
    const res = l.reserve({ ...ctx }, '20');
    expect(l.balance({ ...ctx }).atual.toString()).toBe('100');
    expect(l.balance({ ...ctx }).reservado.toString()).toBe('20');
    expect(l.balance({ ...ctx }).disponivel.toString()).toBe('80');
    const mov = l.commitReservation(res.id, 'sale_out', { responsible: 't', actorId: 'u', idempotencyKey: 'c' });
    expect(mov.kind).toBe('sale_out');
    expect(l.balance({ ...ctx }).atual.toString()).toBe('80');
    expect(l.balance({ ...ctx }).reservado.toString()).toBe('0');
  });

  it('não reserva acima do disponível', () => { const l = new Ledger(); seed(l, '5'); expect(() => l.reserve({ ...ctx }, '6')).toThrow(InsufficientStockError); });

  it('transferência em trânsito (2 fases); atômica; multi-loja', () => {
    const l = new Ledger(); seed(l, '100');
    const { transferId } = l.transferOut({ ...ctx, fromStoreId: ST, fromWarehouseId: WH, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '30', responsible: 't', actorId: 'u', idempotencyKey: 'tr' });
    expect(l.balance({ ...ctx, storeId: ST, warehouseId: WH }).atual.toString()).toBe('70'); // origem reduzida
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').emTransito.toString()).toBe('30'); // em trânsito destino
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').atual.toString()).toBe('0');
    l.confirmTransfer({ tenantId: T, transferId, skuId: SKU, toStoreId: 'store2', toWarehouseId: 'wh2', qty: '30', responsible: 't', actorId: 'u', idempotencyKey: 'tr' });
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').atual.toString()).toBe('30');
    expect(l.balanceForSku(T, SKU, 'store2', 'wh2').emTransito.toString()).toBe('0');
  });

  it('lote bloqueado não sai; bloqueado reduz disponível', () => {
    const l = new Ledger();
    l.apply({ ...ctx, kind: 'purchase_in', qty: '10', lotId: 'L1', idempotencyKey: 'p' });
    l.setLotBlocked(T, 'L1', true);
    expect(l.balance({ ...ctx, lotId: 'L1' }).bloqueado.toString()).toBe('10');
    expect(l.balance({ ...ctx, lotId: 'L1' }).disponivel.toString()).toBe('0');
    expect(() => l.apply({ ...ctx, kind: 'sale_out', qty: '1', lotId: 'L1', idempotencyKey: 's' })).toThrow(InsufficientStockError);
  });
});

describe('FEFO/FIFO picking por lote', () => {
  const now = '2026-12-01T00:00:00Z';
  function batch(id: string, expiresAt: string, receivedAt: string, blocked = false): Batch {
    return { id, tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH, code: id, receivedAt, expiresAt, blocked, quantity: 0 as any };
  }
  it('FEFO escolhe validade mais cedo; pula bloqueado/expirado', () => {
    const l = new Ledger();
    l.apply({ ...ctx, kind: 'purchase_in', qty: '10', lotId: 'A', idempotencyKey: 'a' });
    l.apply({ ...ctx, kind: 'purchase_in', qty: '10', lotId: 'B', idempotencyKey: 'b' });
    l.apply({ ...ctx, kind: 'purchase_in', qty: '10', lotId: 'C', idempotencyKey: 'c' });
    const batches = [batch('A', '2026-12-20', '2026-01-01'), batch('B', '2026-12-05', '2026-02-01'), batch('C', '2026-12-10', '2026-03-01', true)];
    const picks = l.pick({ tenantId: T, skuId: SKU, storeId: ST, warehouseId: WH }, '15', { nowIso: now, mode: 'FEFO', batches });
    expect(picks[0]!.lotId).toBe('B'); // validade mais cedo usável
    expect(picks[0]!.qty.toString()).toBe('10');
    expect(picks[1]!.lotId).toBe('A'); // C bloqueado pulado
    expect(picks[1]!.qty.toString()).toBe('5');
    expect(picks.find((p) => p.lotId === 'C')).toBeUndefined();
  });
});

describe('multi-tenant + auditoria', () => {
  it('não cruza tenant', () => { const l = new Ledger(); seed(l, '10'); expect(l.balanceForSku('outro', SKU, ST, WH).atual.toString()).toBe('0'); });
  it('auditoria append-only quem/quando/o quê', () => { const l = new Ledger(); seed(l, '10'); const ev = l.audit.all(T); expect(ev.length).toBeGreaterThan(0); expect(ev[0]!.actorId).toBe('u1'); expect(ev[0]!.action).toContain('movement'); });
});
