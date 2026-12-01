import { Ledger, type ApplyMovementInput, type Movement } from '@orquestra/core';
import { getPrisma, prismaConfigured } from './prisma';
import { prismaApplyMovement } from './prisma-ledger';

// Persistência: Prisma/PostgreSQL quando PERSISTENCE=prisma + DATABASE_URL; senão núcleo in-memory.
// Invariantes preservados nos dois caminhos. Ver prisma-ledger.ts (atômico no Postgres).
// Neste ambiente sem PostgreSQL vivo, caminho in-memory é o exercido; Prisma não verificado contra PG real.
declare global { var __orquestraLedger: Ledger | undefined; }

export function getLedger(): Ledger {
  if (!globalThis.__orquestraLedger) globalThis.__orquestraLedger = new Ledger();
  return globalThis.__orquestraLedger;
}

/** Aplica movimentação persistindo. Prisma: transação atômica no Postgres. In-memory: núcleo @orquestra/core. */
export async function applyMovement(input: ApplyMovementInput): Promise<Movement> {
  if (prismaConfigured()) return prismaApplyMovement(getPrisma(), input);
  return getLedger().apply(input);
}
