# Migrations

Fonte de verdade: `../prisma/schema.prisma`. **Migrations Prisma em `../prisma/migrations`** (`0001_init`, `0002_invariants`, `0003_rls`).

Aplicar (requer **PostgreSQL vivo** + `DATABASE_URL`):
```bash
pnpm --filter @orquestra/db prisma:generate
pnpm --filter @orquestra/db prisma:deploy        # prisma migrate deploy -> 0001_init + 0002_invariants + 0003_rls
pnpm --filter @orquestra/db seed                 # seed demo (NÃO inventa dado fiscal)
```
Equivalente manual: `prisma migrate deploy` + aplicar `migrations/0001_invariants.sql` + `migrations/0002_rls.sql`.

## Conteúdo
- **0001_init:** schema (tabelas core + RBAC + ledger + compras + NF-e + inventário + aprovações + auditoria + webhooks/api keys). **Decimal** (numeric), sem float. Append-only `movements`. UNIQUE idempotência.
- **0002_invariants (0001_invariants.sql):** triggers append-only `movements`/`audit_events`; view `v_stock_ledger_sum`.
- **0003_rls (0002_rls.sql):** **Row-Level Security** multi-tenant; `app_current_tenant()`; `SET LOCAL app.tenant_id`. Role de app sem `BYPASSRLS`.

**HONESTIDADE:** neste ambiente **não há PostgreSQL vivo**; migrations **não aplicadas** aqui. `prisma validate`+`generate` OK; `prisma migrate diff` gerou `0001_init`. **Atomicidade/locking/RLS não testados contra PG real.** Ver `docs/QA-FASE13.md` + `PENDENCIAS.md`.
