# Orquestra — SaaS de Gestão de Estoque para Mercados (Brasil)

Construído a partir do pacote de prompts **`PROMPTS-DESENVOLVIMENTO.md`** (entregue pelo OpenCode #4).
**Fonte única de verdade:** [`REQUISITOS-ESTOQUE.md`](./REQUISITOS-ESTOQUE.md). Em conflito, ela vence.
Pipeline **Fase 0→13** (MVP = Fases 0–11; 12–13 incrementais). **Testes verdes por fase; não seguir adiante com teste vermelho.**

## Stack (convenção global)
**TypeScript + Next.js + API + PostgreSQL + Prisma + Redis + fila (BullMQ) + Zod, monorepo (pnpm).**
- `packages/core` — **núcleo de domínio puro** (`@orquestra/core`): invariantes + todas as fases, **testado**.
- `packages/schemas` — **Zod** (`@orquestra/schemas`).
- `packages/db` — **Prisma** schema **PostgreSQL** + migration + triggers + seed (`@orquestra/db`).
- `apps/web` — **Next.js** (PT-BR + i18n, mobile-first, acessibilidade, BRL, tz `America/Sao_Paulo`, datas ISO, **API versionada `/api/v1`**, webhooks).
- `apps/worker` — **BullMQ** (alertas/notificações; **Redis** em runtime).

## Invariantes (nunca violar) — implementados + testados em `packages/core`
Operações atômicas na baixa · **idempotência** · **saldo = soma do ledger append-only** · **nunca saldo negativo indevido** (reserva explícita; override só explícito+auditado) · **auditoria** (quem/quando/o quê) · **multi-tenant isolado** · multi-loja/depósito · **RBAC** + segregação + aprovações · TLS · criptografia em repouso · **LGPD** · segredos fora do código.
**Dinheiro/quantidade decimal; sem float.** Unidade base + **fator de conversão de embalagem** (master→fardo→un).
**Regulação Brasil: capturar/transportar, não emitir fiscal** (NF-e/NFC-e, SPED, CFOP, CEST, NCM, ICMS/PIS/COFINS, ST, origem, regime; vigilância sanitária, lote, validade, rastreabilidade). **Conformidade = apoio, não substitui contador/emissor fiscal.**
**Fora de escopo (Won't §27):** substituir PDV · emitir NF-e como ERP completo · contabilidade · RH · delivery próprio. **Integração sim; reconstruir não.**

## Rodar
```bash
pnpm install
pnpm test          # 48 testes verdes, sem serviços externos
pnpm -r build      # build pacotes + Next
pnpm --filter @orquestra/web dev
# Produção: DATABASE_URL (PostgreSQL) + REDIS_URL (Redis); pnpm --filter @orquestra/db prisma:deploy; worker BullMQ
```
**Honestidade:** neste ambiente **não há PostgreSQL/Redis vivos**. Persistência Prisma, triggers SQL, RLS, Redis/BullMQ, e-mail/WhatsApp e integrações reais de PDV/fiscal são **artefatos/scaffold + testes de domínio**; ver [`PENDENCIAS.md`](./PENDENCIAS.md). **Nenhum dado fiscal ou de mercado foi inventado; itens `[hipótese]` marcados.**

## Fases (cada: código + testes + README curto + pendências + resumo)
- **F0** scaffolding/auth/tenancy/observabilidade/CI — `apps/web`, `packages/*`, invariantes, RBAC.
- **F1** schema — `packages/db/prisma/schema.prisma` + migration + seed.
- **F2** ledger+saldo+lote+FEFO — `packages/core/src/ledger.ts`.
- **F3** movimentações + transferência + shrinkage — `movements.ts`.
- **F4** NF-e entrada — `nfe.ts`.
- **F5** PDV/ERP sync + offline — `pdv.ts`.
- **F6** compras/reposição — `purchasing.ts`.
- **F7** inventário — `inventory.ts`.
- **F8** lote/validade — `lots.ts` + `batch.ts`.
- **F9** multi-tenant/RBAC/aprovações/auditoria — `tenancy.ts` + `approvals.ts` + `audit.ts`.
- **F10** alertas — `alerts.ts` + `apps/worker`.
- **F11** relatórios/dashboards + CSV — `reports.ts`.
- **F12** previsão v1 — `forecast.ts`.
- **F13** API pública + webhooks + QA — `webhooks.ts` + `apps/web/app/api/v1/*` + `docs/QA-FASE13.md`.
