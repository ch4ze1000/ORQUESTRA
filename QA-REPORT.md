# Relatório QA — ORQUESTRA (monorepo pnpm)

**Papel:** QA + correção de bugs. **Fonte única de verdade:** `REQUISITOS-ESTOQUE.md`. Prompts: `PROMPTS-DESENVOLVIMENTO.md`. Pendências honestas: `PENDENCIAS.md`. QA Fase 13: `docs/QA-FASE13.md`.
**Ambiente:** Windows, Node v26.12.1, pnpm 12.11.2. **Sem PostgreSQL vivo e sem Redis vivo** (ver "O que NÃO foi testado").
**Nada fiscal/mercado inventado; `[hipótese]` preservado; PDV/fiscal não reconstruídos.**

---

## 1. Pipeline executado (comandos + resultado)

| Passo | Comando | Resultado |
|---|---|---|
| install | `pnpm install` | OK (6 workspace projects, up to date) |
| testes | `pnpm test` | **64 verdes** (5 arquivos). Baseline original: **48**. Adicionei **16 testes de regressão**. Nenhum vermelho. |
| typecheck | `pnpm typecheck` (`tsc -b`) | OK |
| build | `pnpm -r build` (`tsc -p` por pacote + `next build` + worker) | OK. Next 15.5.27 compilado; rotas `/`, `/_not-found`, `/api/v1/health`, `/api/v1/movements`, `/api/v1/stock`, `/api/v1/webhooks/pdv`. |
| Prisma | `prisma validate` + `prisma generate` (`@orquestra/db`, Prisma CLI 6.19.3) | schema **válido**; client gerado. **`DATABASE_URL` precisa existir no env mesmo só para validate; nenhuma conexão real é feita.** |
| migrations | revisão `packages/db/migrations/0001_invariants.sql` | **NÃO aplicada** (sem PostgreSQL). Triggers append-only `movements`/`audit_events`, view `v_stock_ledger_sum`, TODO de **RLS** multi-tenant. |

**Build final testada:** `packages/core/dist`, `packages/schemas/dist`, `packages/db` (Prisma client gerado), `apps/worker/dist`, `apps/web/.next`. Comando único raiz: `pnpm -r build`; testes: `pnpm test`.

---

## 2. Revisão de invariantes (checklist)

**Já verificados pelos 48 testes + revisão de código + 16 testes novos:**
- **Atomicidade** — `Ledger.apply` snapshot + rollback; `transfer` rollback completo; `commitReservation` restaura reserva. **[Corrigido] rollback agora restaura também o mapa de idempotência.**
- **Idempotência** — `idempotencyKey` obrigatória (1..255, trim); `(tenantId|key)`; mesma chave não duplica. **PDV** idempotente por `(source,eventId,pdvCode)`. **Webhook dedupe** + **backoff exponencial**. Prisma `@@unique([tenantId, idempotencyKey])`.
- **Saldo = soma do ledger append-only** — saldo sempre recomputado de `movements`; `reconcile` (ver abaixo). Prisma `v_stock_ledger_sum`. Movements retornados como cópias (sem mutação interna).
- **Nunca saldo negativo indevido** — `apply` rejeita saída se `atual - baseQty < 0`; **override só `allowNegative` explícito + auditoria** (`allowNegativeOverride`). **[Corrigido] `allowNegative` NÃO contorna lote bloqueado.**
- **Reserva** — `reserve` não baixa `atual`, reduz `disponivel`; não reserva acima do disponível; `release`; `commitReservation` atômico; `disponivel = atual - reservado - bloqueado`.
- **Em trânsito** — transferência 2 fases (`transferOut`/`confirmTransfer`) + atômica `transfer`. **[Corrigido] `transfer_in` não pode exceder pendente em trânsito; sem `transfer_out` não infla saldo; conservação total; recebimento parcial reduz pendente.**
- **Bloqueado** — lote bloqueado reduz `disponivel`; não sai; `recall`/`blockBatch`. **[Corrigido] bloqueio multi-tenant + não contornável por `allowNegative`.**
- **FEFO/FIFO** — `fefoCompare` (validade asc, sem validade por último; desempate `receivedAt`), `fifoCompare`; picking pula bloqueado/expirado; lote sem lote por último.
- **Lote** — `Batch` (código, `expiresAt`, `receivedAt`, bloqueio, `recall`, rastreabilidade `supplierBatchCode`/`nfeKey`, `manufacturedAt`); alertas D-7/D-3/D-1/EXPIRED; `expireBatch` (**[corrigido]**); `traceability`.
- **Multi-tenant** — `assertTenant`, chaves `keyString` com `tenantId`, `allMovements(tenant)`, audit por tenant. **[Corrigido] lote bloqueado por `(tenantId|lotId)`.** *RLS no Postgres = pendência.*
- **RBAC** — 7 papéis, permissões, `assertPermission`, `assertTenant`, `assertStoreScope`, escopo loja/depósito, **segregação de funções** (`assertSegregation`), **aprovações**. *aplicação no app/web = pendência; core enforça quando `actor` é passado.*
- **Auditoria** — `AuditLog` append-only, quem/quando/o quê, `before`/`after`, `meta`, `allowNegativeOverride`. Prisma `audit_events` append-only. *Persistência real = pendência.*
- **Decimal sem float** — `decimal.js`, precisão 40, `ROUND_HALF_EVEN`, escala money=2/qty=6, `toDb`, strings; sem `parseFloat`. **[Corrigido] `schemas` não usa `Number(s)`. [Corrigido] `abcCurve` + `dynamicAbc` sem float; fronteira exata em Decimal.** (Previsão Fase 12 é **estatística** em `number`, não ledger; honesta, sem prometer precisão.)
- **Fator de conversão** — `packagingFactor`, `baseQty = qty × fator`, master→fardo→un; `reconcile` valida `baseQty == qty*fator`. NF-e `packageFactor`.
- **NF-e = captura, não emissão** — `parseNfe` + `reconcileNfe` (qty/preço/lote/CNPJ/extra/missing; fator); **não emite NF-e**; não inventa NCM/CFOP/CEST/origem/regime; SPED/tributos = apoio. *emissor fiscal externo = pendência.*
- **PDV idempotente** — `applyPdvSale`, `OfflineQueue`, conflitos (`reject`/`allow_negative_audited`/`merge`); webhook `/api/v1/webhooks/pdv`. *integração real por PDV = pendência; não reconstruído.*
- **Previsão baseline + fallback** — `forecastSku`: baseline SMA sempre; cold-start; Holt-Winters aditivo; `notWorseThanBaseline`. **[Corrigido] fallback verificado de verdade (`backtestSeasonal` HW-vs-baseline rolling-origin), não baseline-vs-baseline.** WMAPE/MASE; recalibração; `expiryLossRisk='unknown'` (não inventa); `[hipótese]` marcado. (GBM/Croston/quantile/conformal = backlog honesto.)
- **HMAC webhooks** — HMAC-SHA256 `sha256=<hex>`, `timingSafeEqual`, comprimento; segredo fora do código. **[Corrigido] se `WEBHOOK_SECRET` setado, assinatura OBRIGATÓRIA + válida; header ausente rejeita 401.** `X-Orquestra-Signature`. *persistência de API key hash + rate limit = pendência.*

### `reconcile` — verificação real (não check vazio)
Antes retornava `ok:true` sempre. Agora reconstrói totais por chave do zero e verifica: saldo==soma; `baseQty==qty*fator`; ids únicos; idempotência íntegra; **saldo negativo só com override `allowNegativeOverride` auditado**; multi-tenant. Retorna `ok=false` + `mismatches`.

---

## 3. Bugs reais corrigidos (com evidência)

1. **`expireBatch` sempre lançava `InsufficientStockError`.** Bloqueava lote antes de registrar `loss_expired`, e `apply` rejeita saída de lote bloqueado. **Prova empírica** (`InsufficientStockError: lote bloqueado: L1`). Fix: aplicar perda **antes** de bloquear; só bloqueia se a saída tiver sucesso. `packages/core/src/lots.ts`.
2. **`allowNegative` contornava lote bloqueado.** Blocked-lot check tinha `&& !input.allowNegative`. Invariante forte restaurado; `allowNegative` vale só para saldo negativo (com auditoria). `packages/core/src/ledger.ts`.
3. **Bloqueio de lote não era multi-tenant.** `blockedLots` por `lotId` puro; tenant A bloqueando `L1` afetava tenant B `L1`. Fix: `(tenantId|lotId)`; `setLotBlocked(tenantId, lotId, blocked)`, `isLotBlocked(tenantId, lotId)`. Callers + testes ajustados. **(mudança de API.)**
4. **Webhook PDV HMAC bypass.** `if (secret && sig && ...)` deixava passar sem assinatura quando `WEBHOOK_SECRET` setado. Fix: `if (secret && (!sig || !verifySignature(...))) 401`. `apps/web/app/api/v1/webhooks/pdv/route.ts`.
5. **`Ledger.reconcile` era no-op** (`ok:true` constante; comentário "proves nothing"). Fix: verificação real (§2).
6. **Atomicidade incompleta.** `apply` não restaurava `idempotency` no rollback. Fix: snapshot+restore.
7. **`transfer_in` podia inflar saldo.** Sem validar contra em-trânsito pendente; `transfer_in` sem `transfer_out` inflava; em-trânsito negativo. Fix: rejeita `baseQty > pendente`. Conservação + recebimento parcial.
8. **Previsão fallback era trivialmente verdadeiro.** `backtestRollingOrigin(method='sma')` comparava baseline com baseline; HW nunca caía para baseline. Fix: `backtestSeasonal` (HW vs baseline rolling-origin); `notWorseThanBaseline` real; `quality` reflete HW. **Prova empírica** (ruído→`baseline_sma_fallback`; sazonal→`holt_winters_additive`).
9. **`abcCurve` (Fase 7/11) usava `Number()` float** apesar de `DecimalInput`. Fix Decimal. **Fronteira 80/95 exata.**
10. **`dynamicAbc` (Fase 12) usava `number`.** Fix Decimal; `DecimalInput`.
11. **`schemas` `PositiveDecimal`/`NonNegativeDecimal` usavam `Number(s)`.** Fix pure-string sem float; trata underflow numérico e `-0`. **Decimal-string permanece.**

**Testes errados?** Nenhum dos 48 originais estava errado; mantidos verdes. Ajustei **3 pontos** de chamada nos testes para a nova assinatura `setLotBlocked(tenant,...)`/`isLotBlocked(tenant,...)`. **Adicionei 16 testes** (`packages/core/test/qa-fixes.test.ts`, `packages/schemas/test/decimal.test.ts`) cobrindo cada correção. Nenhum teste afrouxado.

---

## 4. O que NÃO foi testado (honestidade; sem serviços vivos)

- **PostgreSQL vivo:** sem instância. `prisma validate`+`generate` OK; **migrations NÃO aplicadas** (`0001_invariants.sql`, `prisma migrate deploy`, seed). **Atomicidade/locking/concorrência real no Postgres NÃO testada.** Invariantes hoje garantidos **in-memory** no `@orquestra/core`; `apps/web` usa ledger in-memory; **persistência Prisma ainda não ligada** (`apps/web/lib/ledger.ts` TODO). `apps/web` movements route **não passa `actor`** (auth real pendente). **RLS** pendente. `v_stock_ledger_sum` + triggers append-only revisados, não executados. `DATABASE_URL` placeholder só para validate.
- **Redis + BullMQ:** sem Redis vivo. `apps/worker` **compila**; conexão só em runtime. **Entrega real de notificação e-mail/WhatsApp/app NÃO implementada** (contrato `Notifier`; canal externo pendente). Backoff/dedupe testados unitariamente.
- **e2e / integração / concorrência real / performance / segurança (SAST/RLS/injeção) / LGPD:** pendências (ver `PENDENCIAS.md`, `docs/QA-FASE13.md`). `pnpm lint` é stub. CI não configurado.
- **Auth prod / API key:** scaffold; HMAC webhook (não API-key-persistida); rate limiting; OpenAPI/SDK; paginação; Excel/PDF (CSV pronto) = pendências.
- **Fiscal:** NF-e **captura**, não emissão; NCM/CFOP/CEST/origem/regime **não preenchidos**; validar com contador; XML real/fictício robusto = pendência. SPED/tributos = apoio.
- **Pendências honestas preservadas** (`PENDENCIAS.md`): não inventar; Won't (substituir PDV, emitir NF-e ERP, contabilidade, RH, delivery); backlog Should/Could (Fase 12 avançada, app mobile, multicanal, etc.).
- **Limitação do meu sandbox:** sem PostgreSQL/Redis ao vivo, sem emissor fiscal, sem PDV real, sem rede externa para validar fontes de mercado. `pnpm lint` stub.

---

## 5. Artefatos
- Build: `packages/{core,schemas}/dist`, `apps/worker/dist`, `apps/web/.next`, Prisma client gerado; `packages/db/migrations/0001_invariants.sql`.
- Testes: `packages/core/test/{money,ledger,phases,qa-fixes}.test.ts`, `packages/schemas/test/decimal.test.ts`. **64 verdes.**
- Correções: `packages/core/src/{ledger,lots,forecast,inventory}.ts`, `packages/schemas/src/index.ts`, `apps/web/app/api/v1/webhooks/pdv/route.ts`.
