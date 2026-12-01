# Pendências / TODO (honestidade — não inventar; reportar o que ficou faltando)

## Requer serviços externos (não disponíveis neste sandbox)
- **PostgreSQL vivo:** aplicar `packages/db/migrations/0001_invariants.sql`, `prisma migrate deploy`, seed; **reforçar RLS multi-tenant** (TODO na migration); rodar **testes de integração Prisma** (hoje domínio testado in-memory). Persistência real ainda **não** ligada ao app (`apps/web/lib/ledger.ts` usa núcleo in-memory; TODO plugar repository Prisma mantendo invariantes + transação atômica no Postgres).
- **Redis + BullMQ:** `apps/worker` compila; conexão só em runtime; **entrega real de notificação e-mail/WhatsApp/app** não implementada (contrato `Notifier`); canal WhatsApp/E-mail exige provedor.
- **Auth/LGPD prod:** scaffold; falta auth real (OAuth/SSO/MFA), criptografia em repouso em campos sensíveis, rotação de segredos, política de retenção/expurgo LGPD, backup automático + recuperação testada. TLS em prod. Segredos em vault.
- **CI:** workflow de CI (lint/typecheck/test/build + migrations + testes de integração) — `pnpm lint` é stub. **Observabilidade:** logs/métricas/alertas (OpenTelemetry) — pendência.

## Fiscal (captura, não emissão) — não inventar
- **NF-e/NFC-e:** parser de NF-e entrada + conciliação (Fase 4) **não** é emissão fiscal. Não emitir NF-e como ERP (Won't). Validar **NCM/CFOP/CEST/origem/regime/ST** com contador; **não preencher dados fiscais reais**. SPED/tributos = **apoio**. Integração com emissor fiscal externo = pendência.
- NF-e real/fictício de teste; robustez de schema NF-e 4.0; manifestação do destinatário; eventos; notas canceladas/denegadas. Reconciliação de divergências avançada.

## PDV/ERP
- Integrações reais por PDV (API/webhook/arquivo) + mapeamento persistido; **offline-first** robusto + resolução de conflito avançada (hoje contrato + fila in-memory); não reconstruir PDV.

## Fase 12 (previsão) — pragmático, **não prometer precisão**
- Implementado **baseline sempre + fallback**, SMA/WMA/exp, Holt-Winters aditivo, tendência, sazonalidade semanal/anual, **calendário BR** (nacional+comercial, Páscoa), promoção flag, safety stock, reorder point, cobertura, lead time, risco ruptura, sugestão compra, CMV/margem projetada, ABC dinâmica, cold-start por categoria, **WMAPE/MASE**, backtesting rolling-origin, recalibração, fallback baseline.
- **Backlog §Should/Could (não bloquear MVP):** GBM (LightGBM/XGBoost), **quantile P50/P90**, **conformal**, **Croston/TSB** intermitente, **Prophet**, SARIMA/ETS, regressão variáveis externas (clima, promoção estruturada, feriado regional), **reconciliação hierárquica**, hierarquia agregação, **re-treino** periódico, **previsão vs realizado** persistido, **risco perda validade** quantitativo (hoje `unknown`, não inventa), sazonalidade regional/safra, multicanal. `[hipótese]` itens de mercado (fonte §4.3) não verificados.
- **Previsão de preço de insumo, anomalia, OCR nota, classificação, chat/assistente (IA)** = fonte §Could; backlog.

## MVP / escopo
- **Won't (não fazer):** substituir PDV, emitir NF-e ERP completo, contabilidade, RH, delivery próprio.
- **Should/Could backlog (fonte §13–26):** app mobile (câmera/balança/offline, leitor barras, etiquetagem), pricing real pós-imposto, histórico fornecedor (lead time médio/fill-rate persistido), múltiplas listas preço persistidas, contrato, conciliação SPED, multicanal/reservas canal, aprovações persistidas, IA, marketplace, fiado digital `[hipótese]`, geolocalização/roteirização, sustentabilidade/perda evitada/doação.
- **i18n:** PT-BR + estrutura messages (pt-BR/en); completar traduções e detector de locale. **Mobile-first/acessibilidade** base; testes a11y pendência. **BRL/tz America/Sao_Paulo/datas ISO** no domínio; formatação na UI pendência.
- **API pública Fase 13:** versionada `/api/v1`, HMAC webhooks + dedupe + backoff; falta auth por API key persistida (hash), rate limiting, OpenAPI/SDK gerado, paginação, **Excel/PDF export** (CSV pronto), e2e/segurança/performance (ver QA).
- **Export CSV** pronto; **Excel/PDF** pendência (worker). **Dashboard rápido** shell; agregações/cache Redis pendência.

## QA / testes
- **48 testes verdes** (unit/invariantes/fases). Faltam: **testes de concorrência real** contra Postgres (atomicidade/locking), integração, **e2e**, segurança (SAST, RLS, injeção), performance/escala, LGPD. Ver `docs/QA-FASE13.md`.
- **Não inventar números de mercado** (fonte §"Nota de honestidade"). `[hipótese]` marcado. Se faltar info: perguntar ou `TODO`.
