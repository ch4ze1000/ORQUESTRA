# FASE 13 — QA final (checklist MoSCoW + testes + segurança/LGPD + perf + observabilidade)

Fonte: REQUISITOS-ESTOQUE.md §2/§3 + PROMPTS-DESENVOLVIMENTO Fase 13. **Relatório + backlog restante.**

## Automatizado (verde)
- `pnpm test` → **48 testes** (unit + invariantes + fases 0–13 + previsão + webhooks + NF-e + PDV + RBAC + aprovações + relatórios).
- `pnpm -r build` → pacotes + **Next.js** build OK. `prisma validate` + `prisma generate` OK. **Prisma schema válido.**

## Invariantes verificados por teste
atomicidade/rollback · idempotência · saldo=soma ledger · sem saldo negativo indevido (+override auditado) · reserva · em trânsito · bloqueado · FEFO/FIFO · lote bloqueado/recall · multi-tenant · RBAC · segregação · auditoria · decimal sem float · fator conversão · HMAC webhook · dedupe · backoff.

## Checklist MoSCoW (fonte §2) — status honesto
**Must (MVP):** SKU cadastro completo (schema+core; UI/API pendência) · saldo atual/reservado/disponível/em trânsito/bloqueado + kardex + multi-loja ✓ · movimentações entrada/saída/perda/ajuste/transferência ✓ · NF-e entrada + conciliação ✓(parser; sem emissor) · PDV/ERP baixa automática + idempotência + offline ✓(contrato; integração real pendência) · compras/reposição + recebimento parcial + lista + comparação ✓ · inventário total/cíclico/ABC + bloqueio + ajuste + histórico ✓ · validade/lote D-7/D-3/D-1 FEFO recall bloqueio rastreio ✓ · multi-tenant/loja/depósito RBAC auditoria ✓ · alertas ✓(módulo; entrega pendência) · relatórios + CSV + CMV + margem + shrinkage + ABC ✓ · shrinkage com custo ✓.
**Should/Could:** ver `PENDENCIAS.md`. **Won't:** não implementado (correto).

## Segurança / LGPD
TLS · segredos fora código · HMAC · append-only audit · multi-tenant (+RLS pendência) · RBAC · LGPD (retenção/expurgo pendência) · criptografia repouso pendência · API key hash pendência · rate limit pendência.

## Performance / observabilidade
Decimal · índices Prisma · kardex · saldo materializado reconstruível (`v_stock_ledger_sum`); cache Redis + OTel pendência; testes perf pendência.

## Não-funcionais (fonte §3) — pendências
Disponibilidade/backup · offline-first app · i18n completo · a11y testes · API docs OpenAPI/SDK · **nada inventado**; `[hipótese]` marcado.
