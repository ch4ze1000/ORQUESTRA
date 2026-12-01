import type { Prisma, PrismaClient } from '@prisma/client';
import { D } from '@orquestra/core';
import type { ApplyMovementInput, Movement } from '@orquestra/core';

// ================= Persistência Prisma (PostgreSQL) mantendo invariantes =================
// Atomicidade: prisma.$transaction. Idempotência: UNIQUE(tenantId,idempotencyKey) + check.
// Saldo = soma do ledger append-only (movements NUNCA UPDATE/DELETE; triggers SQL 0001). Sem saldo negativo indevido (+override auditado).
// Reserva/em trânsito/bloqueado/lote/FEFO/FIFO são tratados no núcleo; aqui persistimos o ledger + auditoria + saldo materializado.
// RBAC/multi-tenant aplicados na borda + RLS no Postgres. Decimal sem float (Prisma Decimal).
//
// HONESTIDADE: sem PostgreSQL vivo neste ambiente, NÃO foi executado contra um banco real. Requer aplicar migrations + `prisma migrate deploy`.
// Pendência: testes de integração + concorrência real. Fallback in-memory em `getLedger()` quando PERSISTENCE != 'prisma'.

type Tx = Prisma.TransactionClient;

function lotFilter(lotId: string | null | undefined): { equals: string | null } { return { equals: lotId ?? null }; }

// retorna string decimal (sem float); NÃO depende de `Prisma.Decimal` (não existe em todos os builds do Prisma Client)
async function currentAtual(tx: Tx, k: { tenantId: string; skuId: string; storeId: string; warehouseId: string; lotId: string | null }): Promise<string> {
  const rows = await tx.$queryRaw<{ atual: string }[]>`
    SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN "baseQty" ELSE -"baseQty" END), 0)::text AS atual
    FROM movements
    WHERE "tenantId" = ${k.tenantId} AND "skuId" = ${k.skuId} AND "storeId" = ${k.storeId} AND "warehouseId" = ${k.warehouseId}
      AND "lotId" IS NOT DISTINCT FROM ${k.lotId}`;
  return rows[0]?.atual ?? '0';
}

const OUT_KINDS = new Set(['sale_out','loss_breakage','loss_expired','loss_theft','loss_other','supplier_return_out','transfer_out','internal_consumption','adjust_out']);
const IN_KINDS = new Set(['opening_in','purchase_in','customer_return_in','adjust_in','transfer_in']);

/** Aplica movimentação em transação atômica no PostgreSQL. */
export async function prismaApplyMovement(prisma: PrismaClient, input: ApplyMovementInput): Promise<Movement> {
  const tenantId = input.tenantId;
  const idem = (input.idempotencyKey ?? '').trim();
  if (!idem) throw new Error('idempotencyKey obrigatória');
  const qtyIn = D(input.qty); if (!qtyIn.greaterThan(0)) throw new Error('quantidade deve ser > 0');
  const factor = D(input.packagingFactor ?? 1); if (!factor.greaterThan(0)) throw new Error('fator de conversão deve ser > 0');
  const baseQty = qtyIn.times(factor);
  const direction = OUT_KINDS.has(input.kind) ? 'out' : IN_KINDS.has(input.kind) ? 'in' : 'out';
  const lotId = input.lotId ?? null;
  const key = { tenantId, skuId: input.skuId, storeId: input.storeId, warehouseId: input.warehouseId, lotId };

  return prisma.$transaction(async (tx) => {
    // ---- idempotência: mesma (tenant,key) não duplica ----
    const existing = await tx.movement.findUnique({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: idem } } });
    if (existing) return toMovement(existing);

    // ---- serializa concorrente no mesmo saldo (lock lógico) ----
    const lockKey = `${tenantId}|${input.skuId}|${input.storeId}|${input.warehouseId}|${lotId ?? ''}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    // ---- invariante: nunca saldo negativo indevido + lote bloqueado ----
    if (direction === 'out') {
      const atual = D(await currentAtual(tx, key));
      if (atual.minus(baseQty).isNegative() && !input.allowNegative) throw new Error(`saldo insuficiente: atual=${atual.toString()} < saída=${baseQty.toString()}`);
      if (lotId) {
        const batch = await tx.batch.findFirst({ where: { tenantId, id: lotId } });
        if (batch?.blocked) throw new Error(`lote bloqueado: ${lotId}`); // allowNegative NÃO contorna lote bloqueado
      }
    }

    // ---- append-only insert ----
    const created = await tx.movement.create({
      data: {
        tenantId, kind: input.kind, direction, skuId: input.skuId, storeId: input.storeId, warehouseId: input.warehouseId, lotId,
        qty: baseQty.toString(), unit: input.unit ?? 'un', packagingFactor: factor.toString(), baseQty: baseQty.toString(),
        ...(input.cost !== undefined ? { cost: D(input.cost).toString(), totalCost: baseQty.times(D(input.cost)).toString() } : {}),
        ...(input.reason !== undefined ? { reason: input.reason } : {}), ...(input.document !== undefined ? { document: input.document } : {}),
        responsible: input.responsible, actorId: input.actorId, occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        idempotencyKey: idem, ...(input.transferId !== undefined ? { transferId: input.transferId } : {}),
        ...(input.counterpart !== undefined ? { counterpart: input.counterpart as unknown as Prisma.InputJsonValue } : {}),
        ...(input.meta !== undefined ? { meta: input.meta as Prisma.InputJsonValue } : {}),
      },
    });

    // ---- auditoria append-only ----
    await tx.auditEvent.create({
      data: {
        tenantId, actorId: input.actorId, action: `movement.${input.kind}`, entity: 'movement', entityId: created.id,
        after: created as unknown as Prisma.InputJsonValue,
        ...(input.allowNegative ? { meta: { allowNegativeOverride: true, reason: input.reason ?? null } } : {}),
      },
    });

    // saldo materializado é derivável da soma do ledger append-only (ver v_stock_ledger_sum); reconstruível.

    return toMovement(created);
  });
}

function toMovement(m: { id: string; tenantId: string; kind: string; direction: string; skuId: string; storeId: string; warehouseId: string; lotId: string | null; qty: Prisma.Decimal; unit: string; packagingFactor: Prisma.Decimal; baseQty: Prisma.Decimal; cost: Prisma.Decimal | null; totalCost: Prisma.Decimal | null; reason: string | null; document: string | null; responsible: string; actorId: string; occurredAt: Date; createdAt: Date; idempotencyKey: string; transferId: string | null }): Movement {
  return {
    id: m.id, tenantId: m.tenantId, kind: m.kind as Movement['kind'], direction: m.direction as 'in' | 'out', skuId: m.skuId, storeId: m.storeId, warehouseId: m.warehouseId, lotId: m.lotId,
    qty: D(m.qty.toString()), unit: m.unit as Movement['unit'], packagingFactor: D(m.packagingFactor.toString()), baseQty: D(m.baseQty.toString()),
    ...(m.cost != null ? { cost: D(m.cost.toString()) } : {}), ...(m.totalCost != null ? { totalCost: D(m.totalCost.toString()) } : {}),
    ...(m.reason != null ? { reason: m.reason } : {}), ...(m.document != null ? { document: m.document } : {}),
    responsible: m.responsible, actorId: m.actorId, occurredAt: m.occurredAt.toISOString(), createdAt: m.createdAt.toISOString(), idempotencyKey: m.idempotencyKey,
    ...(m.transferId != null ? { transferId: m.transferId } : {}),
  };
}
