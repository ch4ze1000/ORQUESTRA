# Migrations Prisma (PostgreSQL)

Aplicar com `pnpm --filter @orquestra/db prisma:migrate` (requer `DATABASE_URL` apontando para um **PostgreSQL vivo**).
`prisma migrate dev` gera migration SQL a partir de `schema.prisma`.

`0001_invariants.sql` adiciona reforço no banco (defesa em profundidade):

- **Ledger append-only:** trigger `BEFORE UPDATE/DELETE ON movements` que aborta (saldo = soma do ledger; nunca reescrever histórico).
- **Idempotência:** `UNIQUE(tenant_id, idempotency_key)` (já no schema).
- **Multi-tenant:** índices por `tenant_id`; RLS recomendado (política `tenant_id = current_setting('app.tenant_id')`) — ver TODO na migration.
- **Decimal:** `numeric(18,6)` quantidade / `numeric(18,4)` moeda — **sem float**.

**Honestidade:** sem PostgreSQL local neste ambiente, esta migration **não foi aplicada/verificada** aqui. Os invariantes também são garantidos no núcleo `@orquestra/core` (testado). Pendência: aplicar em CI com Postgres + rodar testes de integração.
