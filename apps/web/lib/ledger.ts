import { Ledger } from '@orquestra/core';

// Em produção: persistência via Prisma (packages/db) + transação atômica no PostgreSQL.
// Neste ambiente (sem PostgreSQL vivo), usamos o núcleo in-memory @orquestra/core para API + testes.
// TODO(persistência): plugar repository Prisma mantendo invariantes (append-only, atomicidade, idempotência).
declare global { var __orquestraLedger: Ledger | undefined; }

export function getLedger(): Ledger {
  if (!globalThis.__orquestraLedger) globalThis.__orquestraLedger = new Ledger();
  return globalThis.__orquestraLedger;
}
