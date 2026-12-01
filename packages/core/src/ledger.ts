import { D, type DecimalInput, type Money, type Qty, ZERO, add, isPos, lte, sub } from './money.js';
import { newId, normalizeIdempotencyKey } from './ids.js';
import { AuditLog } from './audit.js';
import type { Actor } from './tenancy.js';
import { assertPermission, assertTenant } from './tenancy.js';
import type { Unit } from './catalog.js';
import { fifoCompare, fefoCompare, isUsable, type Batch } from './batch.js';

// ============================== Tipos ==============================

export interface StockKey {
  tenantId: string;
  skuId: string;
  storeId: string;
  warehouseId: string;
  lotId?: string | null;
}

export type StockKeyInput = Omit<StockKey, 'lotId'> & { lotId?: string | null };

export function keyString(k: StockKey): string {
  return [k.tenantId, k.skuId, k.storeId, k.warehouseId, k.lotId ?? ''].join('|');
}

/** Chave de lote bloqueado: multi-tenant (lote nunca vaza entre tenants). */
export function lotKey(tenantId: string, lotId: string): string {
  return `${tenantId}|${lotId}`;
}

export function normKey(k: StockKeyInput): StockKey {
  return { tenantId: k.tenantId, skuId: k.skuId, storeId: k.storeId, warehouseId: k.warehouseId, lotId: k.lotId ?? null };
}

// Movimentações (Fase 3). Entrada +/-, saída. Fonte §MVP-3.
export type MovementKind =
  // entrada
  | 'opening_in' | 'purchase_in' | 'customer_return_in' | 'adjust_in' | 'transfer_in'
  // saída
  | 'sale_out' | 'loss_breakage' | 'loss_expired' | 'loss_theft' | 'loss_other'
  | 'supplier_return_out' | 'transfer_out' | 'internal_consumption' | 'adjust_out';

export const IN_KINDS: readonly MovementKind[] = ['opening_in', 'purchase_in', 'customer_return_in', 'adjust_in', 'transfer_in'];
export const OUT_KINDS: readonly MovementKind[] = ['sale_out', 'loss_breakage', 'loss_expired', 'loss_theft', 'loss_other', 'supplier_return_out', 'transfer_out', 'internal_consumption', 'adjust_out'];
export const LOSS_KINDS: readonly MovementKind[] = ['loss_breakage', 'loss_expired', 'loss_theft', 'loss_other'];

export function directionOf(kind: MovementKind): 'in' | 'out' {
  return IN_KINDS.includes(kind) ? 'in' : 'out';
}

export interface Movement {
  id: string;
  tenantId: string;
  kind: MovementKind;
  direction: 'in' | 'out';
  skuId: string;
  storeId: string;
  warehouseId: string;
  lotId?: string | null;
  qty: Qty; // positivo; direção no `direction`
  unit: Unit; // unidade informada
  packagingFactor: Qty; // fator p/ unidade base
  baseQty: Qty; // aplicado ao ledger (positivo, unidade base)
  cost?: Money; // custo unitário base (p/ shrinkage/CMV)
  totalCost?: Money; // baseQty * cost
  reason?: string;
  document?: string;
  responsible: string; // responsável
  actorId: string;
  occurredAt: string; // ISO
  createdAt: string; // ISO
  idempotencyKey: string;
  transferId?: string;
  counterpart?: StockKey; // outro lado da transferência
  meta?: Record<string, unknown>;
}

export type ApplyMovementInput = {
  tenantId: string;
  kind: MovementKind;
  skuId: string;
  storeId: string;
  warehouseId: string;
  lotId?: string | null;
  qty: DecimalInput; // positivo
  unit?: Unit;
  packagingFactor?: DecimalInput; // default 1
  cost?: DecimalInput; // custo unitário base
  reason?: string;
  document?: string;
  responsible: string;
  actorId: string;
  occurredAt?: string;
  idempotencyKey: string; // OBRIGATÓRIO (idempotência de integrações)
  transferId?: string;
  counterpart?: StockKey;
  meta?: Record<string, unknown>;
  allowNegative?: boolean; // override explícito + auditoria; viola invariante só com justificativa
};

export interface Balance {
  key: StockKey;
  atual: Qty;
  reservado: Qty;
  disponivel: Qty; // atual - reservado - bloqueado
  emTransito: Qty; // saída em trânsito a caminho desta key
  bloqueado: Qty;
}

export interface KardexEntry {
  movementId: string;
  occurredAt: string;
  kind: MovementKind;
  direction: 'in' | 'out';
  baseQty: Qty;
  signedQty: Qty;
  runningBalance: Qty;
  document?: string;
  reason?: string;
  lotId?: string | null;
  responsible: string;
}

export interface Pick {
  lotId: string | null;
  qty: Qty;
}

export class InsufficientStockError extends Error {
  constructor(message: string) { super(message); this.name = 'InsufficientStockError'; }
}
export class DuplicateIdempotencyError extends Error {
  constructor(key: string) { super(`idempotencyKey já usada: ${key}`); this.name = 'DuplicateIdempotencyError'; }
}

// ============================== Reserva ==============================
export interface Reservation {
  id: string;
  key: StockKey;
  qty: Qty;
  ref?: string;
  createdAt: string;
  status: 'active' | 'released' | 'committed';
}

// ============================== Ledger ==============================
export class Ledger {
  private movements: Movement[] = [];
  private reservations: Reservation[] = [];
  private inTransit = new Map<string, Qty>(); // destKeyString -> qty
  private reserved = new Map<string, Qty>(); // keyString -> qty
  private blockedLots = new Set<string>(); // lotIds
  private idempotency = new Map<string, string>(); // (tenantId|key) -> movementId
  readonly audit: AuditLog;

  constructor(audit?: AuditLog) { this.audit = audit ?? new AuditLog(); }

  // ---------- Aplicação atômica + idempotente ----------
  apply(input: ApplyMovementInput, actor?: Actor): Movement {
    const tenantId = input.tenantId;
    if (actor) { assertTenant(actor, tenantId); assertPermission(actor, 'stock.move'); }

    const idem = normalizeIdempotencyKey(input.idempotencyKey);
    const idemKey = `${tenantId}|${idem}`;
    const existingId = this.idempotency.get(idemKey);
    if (existingId) {
      const existing = this.movements.find((m) => m.id === existingId);
      if (existing) return { ...existing }; // idempotente: não duplica
    }

    const qtyIn = D(input.qty);
    if (!isPos(qtyIn)) throw new Error('quantidade deve ser > 0');
    const factor = D(input.packagingFactor ?? 1);
    if (!isPos(factor)) throw new Error('fator de conversão deve ser > 0');
    const baseQty = qtyIn.times(factor);
    const direction = directionOf(input.kind);
    const key = normKey(input);
    const ks = keyString(key);

    // snapshot p/ atomicidade (inclui idempotência: rollback completo)
    const snapMovementsLen = this.movements.length;
    const snapInTransit = new Map(this.inTransit);
    const snapReserved = new Map(this.reserved);
    const snapIdem = new Map(this.idempotency);

    try {
      // invariante: nunca saldo negativo indevido
      if (direction === 'out' && !input.allowNegative) {
        const currentAtual = this.atualOf(ks);
        if (sub(currentAtual, baseQty).isNegative()) {
          throw new InsufficientStockError(`saldo insuficiente em ${ks}: atual=${currentAtual.toString()} < saída=${baseQty.toString()}`);
        }
      }
      // lote bloqueado não pode sair — invariante forte; NÃO pode ser contornado por allowNegative
      // (allowNegative é override apenas do saldo negativo, com auditoria; lote bloqueado/recall nunca sai).
      if (direction === 'out' && key.lotId && this.blockedLots.has(lotKey(tenantId, key.lotId))) {
        throw new InsufficientStockError(`lote bloqueado: ${key.lotId}`);
      }

      const movement: Movement = {
        id: newId('mov'),
        tenantId,
        kind: input.kind,
        direction,
        skuId: input.skuId,
        storeId: input.storeId,
        warehouseId: input.warehouseId,
        lotId: key.lotId ?? null,
        qty: qtyIn,
        unit: input.unit ?? 'un',
        packagingFactor: factor,
        baseQty,
        ...(input.cost !== undefined ? { cost: D(input.cost) } : {}),
        ...(input.cost !== undefined ? { totalCost: baseQty.times(D(input.cost)) } : {}),
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
        ...(input.document !== undefined ? { document: input.document } : {}),
        responsible: input.responsible,
        actorId: input.actorId,
        occurredAt: input.occurredAt ?? new Date().toISOString(),
        createdAt: new Date().toISOString(),
        idempotencyKey: idem,
        ...(input.transferId !== undefined ? { transferId: input.transferId } : {}),
        ...(input.counterpart !== undefined ? { counterpart: input.counterpart } : {}),
        ...(input.meta !== undefined ? { meta: input.meta } : {}),
      };

      // ajustes de transferência em trânsito
      if (input.kind === 'transfer_out' && input.counterpart) {
        const destKey = keyString(normKey(input.counterpart));
        this.inTransit.set(destKey, add(this.inTransit.get(destKey) ?? ZERO, baseQty));
      } else if (input.kind === 'transfer_in') {
        // só se pode receber o que está em trânsito; nunca inflar saldo nem deixar em trânsito negativo
        const cur = this.inTransit.get(ks) ?? ZERO;
        if (baseQty.greaterThan(cur)) {
          throw new InsufficientStockError(`em trânsito insuficiente em ${ks}: pendente=${cur.toString()} < recebido=${baseQty.toString()}`);
        }
        // reduz em trânsito desta key
        this.inTransit.set(ks, sub(cur, baseQty));
      }

      this.movements.push(movement);
      this.idempotency.set(idemKey, movement.id);

      this.audit.record({
        tenantId, actorId: input.actorId, action: `movement.${input.kind}`, entity: 'movement', entityId: movement.id,
        after: { ...movement },
        ...(input.allowNegative ? { meta: { allowNegativeOverride: true, reason: input.reason ?? null } } : {}),
      });

      return { ...movement };
    } catch (err) {
      // rollback atômico
      this.movements.length = snapMovementsLen;
      this.inTransit = snapInTransit;
      this.reserved = snapReserved;
      this.idempotency = snapIdem;
      throw err;
    }
  }

  // ---------- Transferência entre lojas/depósitos (em trânsito, 2 fases) ----------
  /** Fase 1: envia (reduz origem + registra em trânsito no destino). */
  transferOut(params: {
    tenantId: string; skuId: string; fromStoreId: string; fromWarehouseId: string; toStoreId: string; toWarehouseId: string;
    lotId?: string | null; qty: DecimalInput; unit?: Unit; packagingFactor?: DecimalInput; responsible: string; actorId: string;
    occurredAt?: string; document?: string; reason?: string; idempotencyKey: string;
  }): { transferId: string; out: Movement } {
    const transferId = newId('trf');
    const to: StockKey = normKey({ tenantId: params.tenantId, skuId: params.skuId, storeId: params.toStoreId, warehouseId: params.toWarehouseId, lotId: params.lotId ?? null });
    const out = this.apply({
      tenantId: params.tenantId, kind: 'transfer_out', skuId: params.skuId, storeId: params.fromStoreId, warehouseId: params.fromWarehouseId,
      lotId: params.lotId ?? null, qty: params.qty, unit: params.unit, packagingFactor: params.packagingFactor,
      responsible: params.responsible, actorId: params.actorId, occurredAt: params.occurredAt, document: params.document, reason: params.reason,
      idempotencyKey: `${params.idempotencyKey}|out`, transferId, counterpart: to,
    });
    return { transferId, out };
  }

  /** Fase 2: recebe (reduz em trânsito + aumenta destino). */
  confirmTransfer(params: {
    tenantId: string; transferId: string; skuId: string; toStoreId: string; toWarehouseId: string; lotId?: string | null;
    qty: DecimalInput; unit?: Unit; packagingFactor?: DecimalInput; responsible: string; actorId: string; occurredAt?: string; idempotencyKey: string;
  }): Movement {
    return this.apply({
      tenantId: params.tenantId, kind: 'transfer_in', skuId: params.skuId, storeId: params.toStoreId, warehouseId: params.toWarehouseId,
      lotId: params.lotId ?? null, qty: params.qty, unit: params.unit, packagingFactor: params.packagingFactor,
      responsible: params.responsible, actorId: params.actorId, occurredAt: params.occurredAt,
      idempotencyKey: `${params.idempotencyKey}|in`, transferId: params.transferId,
    });
  }

  /** Transferência atômica (fase 1 + fase 2) com rollback completo. */
  transfer(params: {
    tenantId: string; skuId: string; fromStoreId: string; fromWarehouseId: string; toStoreId: string; toWarehouseId: string;
    lotId?: string | null; qty: DecimalInput; unit?: Unit; packagingFactor?: DecimalInput; responsible: string; actorId: string;
    occurredAt?: string; document?: string; reason?: string; idempotencyKey: string;
  }): { transferId: string; out: Movement; in: Movement } {
    const snapMovementsLen = this.movements.length;
    const snapInTransit = new Map(this.inTransit);
    const snapReserved = new Map(this.reserved);
    const snapIdem = new Map(this.idempotency);
    try {
      const { transferId, out } = this.transferOut(params);
      const inMov = this.confirmTransfer({
        tenantId: params.tenantId, transferId, skuId: params.skuId, toStoreId: params.toStoreId, toWarehouseId: params.toWarehouseId,
        lotId: params.lotId ?? null, qty: params.qty, unit: params.unit, packagingFactor: params.packagingFactor,
        responsible: params.responsible, actorId: params.actorId, occurredAt: params.occurredAt, idempotencyKey: params.idempotencyKey,
      });
      return { transferId, out, in: inMov };
    } catch (err) {
      this.movements.length = snapMovementsLen;
      this.inTransit = snapInTransit;
      this.reserved = snapReserved;
      this.idempotency = snapIdem;
      throw err;
    }
  }

  // ---------- Reservas (reservado reduz disponível; não baixa atual) ----------
  reserve(key: StockKeyInput, qtyIn: DecimalInput, ref?: string): Reservation {
    const k = normKey(key);
    const ks = keyString(k);
    const q = D(qtyIn);
    if (!isPos(q)) throw new Error('quantidade reserva deve ser > 0');
    const disponivel = this.balance(k).disponivel;
    if (lte(disponivel, ZERO) || sub(disponivel, q).isNegative()) throw new InsufficientStockError(`disponível insuficiente para reserva em ${ks}: ${disponivel.toString()}`);
    const res: Reservation = { id: newId('res'), key: k, qty: q, createdAt: new Date().toISOString(), status: 'active', ...(ref !== undefined ? { ref } : {}) };
    this.reservations.push(res);
    this.reserved.set(ks, add(this.reserved.get(ks) ?? ZERO, q));
    return { ...res };
  }

  release(reservationId: string): void {
    const res = this.reservations.find((r) => r.id === reservationId);
    if (!res || res.status !== 'active') return;
    const ks = keyString(res.key);
    this.reserved.set(ks, sub(this.reserved.get(ks) ?? ZERO, res.qty));
    res.status = 'released';
  }

  /** Converte reserva em saída atômica (libera reserva + aplica movimento). */
  commitReservation(reservationId: string, kind: MovementKind = 'sale_out', params: { responsible: string; actorId: string; idempotencyKey: string; document?: string; reason?: string; cost?: DecimalInput; occurredAt?: string }): Movement {
    const res = this.reservations.find((r) => r.id === reservationId);
    if (!res) throw new Error(`reserva não encontrada: ${reservationId}`);
    if (res.status !== 'active') throw new Error(`reserva não ativa: ${reservationId}`);
    if (!OUT_KINDS.includes(kind)) throw new Error(`kind de saída esperado: ${kind}`);
    // libera reserva primeiro (atômico via snapshot interno do apply); se apply falhar, restaura.
    const ks = keyString(res.key);
    const reservedBefore = this.reserved.get(ks) ?? ZERO;
    this.reserved.set(ks, sub(reservedBefore, res.qty));
    try {
      const mov = this.apply({
        tenantId: res.key.tenantId, kind, skuId: res.key.skuId, storeId: res.key.storeId, warehouseId: res.key.warehouseId, lotId: res.key.lotId ?? null,
        qty: res.qty, responsible: params.responsible, actorId: params.actorId, idempotencyKey: params.idempotencyKey,
        ...(params.document !== undefined ? { document: params.document } : {}), ...(params.reason !== undefined ? { reason: params.reason } : {}),
        ...(params.cost !== undefined ? { cost: params.cost } : {}), ...(params.occurredAt !== undefined ? { occurredAt: params.occurredAt } : {}),
      });
      res.status = 'committed';
      return mov;
    } catch (err) {
      this.reserved.set(ks, reservedBefore); // restaura reserva
      throw err;
    }
  }

  // ---------- Bloqueio de lote / recall (multi-tenant: lote não cruza tenant) ----------
  setLotBlocked(tenantId: string, lotId: string, blocked: boolean): void { if (blocked) this.blockedLots.add(lotKey(tenantId, lotId)); else this.blockedLots.delete(lotKey(tenantId, lotId)); }
  isLotBlocked(tenantId: string, lotId: string): boolean { return this.blockedLots.has(lotKey(tenantId, lotId)); }

  // ---------- Saldos ----------
  private atualOf(ks: string): Qty {
    let acc = ZERO;
    for (const m of this.movements) {
      if (keyString({ tenantId: m.tenantId, skuId: m.skuId, storeId: m.storeId, warehouseId: m.warehouseId, lotId: m.lotId ?? null }) !== ks) continue;
      acc = m.direction === 'in' ? add(acc, m.baseQty) : sub(acc, m.baseQty);
    }
    return acc;
  }

  balance(key: StockKeyInput): Balance {
    const k = normKey(key);
    const ks = keyString(k);
    const atual = this.atualOf(ks);
    const reservado = this.reserved.get(ks) ?? ZERO;
    const emTransito = this.inTransit.get(ks) ?? ZERO;
    const bloqueado = k.lotId && this.blockedLots.has(lotKey(k.tenantId, k.lotId)) ? atual : ZERO;
    const disponivel = sub(sub(atual, reservado), bloqueado);
    return { key: k, atual, reservado, disponivel, emTransito, bloqueado };
  }

  /** Saldo agregado por SKU×loja×depósito somando lotes. */
  balanceForSku(tenantId: string, skuId: string, storeId: string, warehouseId: string): Balance {
    const keys = this.keysFor(tenantId, skuId, storeId, warehouseId);
    let atual = ZERO, reservado = ZERO, bloqueado = ZERO;
    for (const k of keys) {
      const b = this.balance(k);
      atual = add(atual, b.atual); reservado = add(reservado, b.reservado); bloqueado = add(bloqueado, b.bloqueado);
    }
    // em trânsito: somar entradas do mapa que casam com tenant|sku|loja|depósito (qualquer lote)
    let emTransito = ZERO;
    for (const [ks, q] of this.inTransit) {
      const [t, s, st, w] = ks.split('|');
      if (t === tenantId && s === skuId && st === storeId && w === warehouseId) emTransito = add(emTransito, q);
    }
    return { key: { tenantId, skuId, storeId, warehouseId, lotId: null }, atual, reservado, disponivel: sub(sub(atual, reservado), bloqueado), emTransito, bloqueado };
  }

  private keysFor(tenantId: string, skuId: string, storeId: string, warehouseId: string): StockKey[] {
    const set = new Map<string, StockKey>();
    const addKey = (k: StockKey) => set.set(keyString(k), k);
    addKey({ tenantId, skuId, storeId, warehouseId, lotId: null });
    for (const m of this.movements) {
      if (m.tenantId === tenantId && m.skuId === skuId && m.storeId === storeId && m.warehouseId === warehouseId) {
        addKey({ tenantId, skuId, storeId, warehouseId, lotId: m.lotId ?? null });
      }
    }
    for (const r of this.reserved.keys()) {
      const [t, s, st, w, lot] = r.split('|');
      if (t === tenantId && s === skuId && st === storeId && w === warehouseId) addKey({ tenantId, skuId, storeId, warehouseId, lotId: lot === '' ? null : lot });
    }
    return [...set.values()];
  }

  // ---------- Kardex ----------
  kardex(key: StockKeyInput): KardexEntry[] {
    const k = normKey(key);
    const ks = keyString(k);
    const list = this.movements
      .filter((m) => keyString({ tenantId: m.tenantId, skuId: m.skuId, storeId: m.storeId, warehouseId: m.warehouseId, lotId: m.lotId ?? null }) === ks)
      .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime() || a.createdAt.localeCompare(b.createdAt));
    let running = ZERO;
    return list.map((m) => {
      const signedQty = m.direction === 'in' ? m.baseQty : m.baseQty.negated();
      running = add(running, signedQty);
      return {
        movementId: m.id, occurredAt: m.occurredAt, kind: m.kind, direction: m.direction, baseQty: m.baseQty, signedQty, runningBalance: running,
        ...(m.document !== undefined ? { document: m.document } : {}), ...(m.reason !== undefined ? { reason: m.reason } : {}),
        lotId: m.lotId ?? null, responsible: m.responsible,
      };
    });
  }

  kardexForSku(tenantId: string, skuId: string, storeId: string, warehouseId: string): KardexEntry[] {
    // kardex agregado: ordena todos os movimentos da SKU na loja/depósito
    const list = this.movements
      .filter((m) => m.tenantId === tenantId && m.skuId === skuId && m.storeId === storeId && m.warehouseId === warehouseId)
      .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime() || a.createdAt.localeCompare(b.createdAt));
    let running = ZERO;
    return list.map((m) => {
      const signedQty = m.direction === 'in' ? m.baseQty : m.baseQty.negated();
      running = add(running, signedQty);
      return { movementId: m.id, occurredAt: m.occurredAt, kind: m.kind, direction: m.direction, baseQty: m.baseQty, signedQty, runningBalance: running, ...(m.document !== undefined ? { document: m.document } : {}), ...(m.reason !== undefined ? { reason: m.reason } : {}), lotId: m.lotId ?? null, responsible: m.responsible };
    });
  }

  // ---------- FEFO/FIFO picking ----------
  pick(key: Omit<StockKeyInput, 'lotId'>, qtyIn: DecimalInput, opts: { nowIso: string; mode?: 'FEFO' | 'FIFO'; batches: Batch[] }): Pick[] {
    const need0 = D(qtyIn);
    if (!isPos(need0)) throw new Error('quantidade pick deve ser > 0');
    const k = normKey({ ...key, lotId: null });
    // lotes disponíveis desta key
    const lotKeys = this.keysFor(k.tenantId, k.skuId, k.storeId, k.warehouseId).filter((x) => x.lotId);
    const candidates: { lotId: string | null; available: Qty; batch?: Batch }[] = [];

    for (const lk of lotKeys) {
      const b = this.balance(lk);
      if (b.disponivel.greaterThan(0)) {
        const batch = opts.batches.find((x) => x.id === lk.lotId);
        if (batch && !isUsable(batch, opts.nowIso)) continue; // lote bloqueado/expirado/recall
        if (this.blockedLots.has(lotKey(lk.tenantId, lk.lotId!))) continue;
        candidates.push({ lotId: lk.lotId ?? null, available: b.disponivel, ...(batch ? { batch } : {}) });
      }
    }
    // quantidade sem lote (lotId null)
    const noLot = this.balance(k);
    if (noLot.disponivel.greaterThan(0)) candidates.push({ lotId: null, available: noLot.disponivel });

    // ordenação FEFO/FIFO; sem lote por último
    const mode = opts.mode ?? 'FEFO';
    candidates.sort((a, b) => {
      if (!a.batch && !b.batch) return 0;
      if (!a.batch) return 1;
      if (!b.batch) return -1;
      return mode === 'FEFO' ? fefoCompare(a.batch, b.batch) : fifoCompare(a.batch, b.batch);
    });

    let need = need0;
    const picks: Pick[] = [];
    for (const c of candidates) {
      if (need.isZero()) break;
      const take = c.available.lessThan(need) ? c.available : need;
      picks.push({ lotId: c.lotId, qty: take });
      need = sub(need, take);
    }
    if (need.greaterThan(0)) throw new InsufficientStockError(`saldo insuficiente para pick em ${keyString(k)}: faltam ${need.toString()}`);
    return picks;
  }

  // ---------- Leitura ----------
  allMovements(tenantId?: string): Movement[] {
    const list = tenantId ? this.movements.filter((m) => m.tenantId === tenantId) : this.movements;
    return list.map((m) => ({ ...m }));
  }

  reservationsList(tenantId?: string): Reservation[] {
    const list = tenantId ? this.reservations.filter((r) => r.key.tenantId === tenantId) : this.reservations;
    return list.map((r) => ({ ...r }));
  }

  /**
   * Verificação real da invariante "saldo == soma do ledger append-only" + integridade.
   * Reconstrói os totais por chave do zero, compara com `balance`, checa baseQty == qty*fator,
   * ids únicos, idempotência íntegra e saldo nunca negativo indevido (só com override auditado).
   * Retorna `ok=false` + `mismatches` quando algo não bate (não é check vazio).
   */
  reconcile(tenantId: string): { ok: boolean; mismatches: { key: string; computed: string }[] } {
    const mismatches: { key: string; computed: string }[] = [];
    const totals = new Map<string, { key: StockKey; total: Qty }>();
    const seenIds = new Set<string>();
    const auditEvents = this.audit.all(tenantId);

    for (const m of this.movements) {
      if (m.tenantId !== tenantId) continue;
      if (seenIds.has(m.id)) mismatches.push({ key: `movement:${m.id}`, computed: `movement id duplicado: ${m.id}` });
      seenIds.add(m.id);
      // baseQty == qty * packagingFactor (fator de conversão; decimal sem float)
      const expectedBase = m.qty.times(m.packagingFactor);
      if (!expectedBase.equals(m.baseQty)) mismatches.push({ key: `movement:${m.id}`, computed: `baseQty=${m.baseQty.toString()} != qty*fator=${expectedBase.toString()}` });
      const k = normKey(m);
      const ks = keyString(k);
      const cur = totals.get(ks)?.total ?? ZERO;
      totals.set(ks, { key: k, total: m.direction === 'in' ? add(cur, m.baseQty) : sub(cur, m.baseQty) });
    }

    for (const [ks, { key, total }] of totals) {
      // saldo == soma do ledger
      const b = this.balance(key);
      if (!b.atual.equals(total)) mismatches.push({ key: ks, computed: `saldo=${b.atual.toString()} != soma=${total.toString()}` });
      // saldo nunca negativo indevido (só com override auditado)
      if (total.isNegative()) {
        const hasOverride = auditEvents.some((e) => {
          const meta = e.meta as Record<string, unknown> | undefined;
          const after = e.after as Partial<Movement> | undefined;
          if (!meta?.['allowNegativeOverride'] || !after) return false;
          try { return keyString(normKey(after as StockKeyInput)) === ks; } catch { return false; }
        });
        if (!hasOverride) mismatches.push({ key: ks, computed: `saldo negativo sem override auditado: ${total.toString()}` });
      }
    }

    // idempotência íntegra: toda chave (deste tenant) mapeia um movimento existente
    const prefix = `${tenantId}|`;
    for (const [idemKey, id] of this.idempotency) {
      if (!idemKey.startsWith(prefix)) continue;
      if (!seenIds.has(id)) mismatches.push({ key: `idempotency:${idemKey}`, computed: `movement inexistente: ${id}` });
    }

    return { ok: mismatches.length === 0, mismatches };
  }
}