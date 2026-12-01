# Pacote de Desenvolvimento — SaaS Gestão de Estoque para Mercados (Brasil)

> Para o agente implementador (**OpenCode**). **Fonte única de verdade:** `REQUISITOS-ESTOQUE.md`. Não duplicar requisitos; em caso de conflito, ele vence.
> **Economia de tokens:** prompts compactos; referenciar a fonte em vez de repetir; uma convenção global em vez de repetir por fase; cada fase depende só de artefatos anteriores.
> **Não inventar** números de mercado nem fatos fiscais; o que estiver marcado **[hipótese]** no fonte é não-verificado; se faltar informação, pergunte ou marque `TODO`, não invente.

## Convenções globais (valem para TODAS as fases)
- **Entregável por fase:** código + testes + README curto + lista `pendências/TODO` + resumo do que foi feito. Rodar testes; **não seguir adiante com teste vermelho**.
- **Stack:** usar o stack do repo se já existir; se repo vazio → **TypeScript + Next.js + API + PostgreSQL + Prisma + Redis + fila (BullMQ) + Zod, monorepo**. Trocar stack **não** altera os invariantes abaixo.
- **Invariantes (nunca violar):** operações atômicas na baixa; **idempotência** de integrações; saldo = soma do **ledger append-only**; **nunca saldo negativo indevido** (reserva explícita); **auditoria** (quem/quando/o quê); **multi-tenant isolado**; multi-loja/depósito; **RBAC**; TLS; criptografia em repouso; **LGPD**; segredos fora do código.
- **Dinheiro/quantidade:** decimal; sem float. Quantidade em unidade base + **fator de conversão de embalagem**.
- **Regulação Brasil (capturar/transportar, não emitir fiscal):** NF-e/NFC-e, SPED, CFOP, CEST, NCM, ICMS/PIS/COFINS, substituição tributária, origem, regime; vigilância sanitária, lote, validade, rastreabilidade; conformidade = **apoio, não substitui contador/emissor fiscal**.
- **UX/dados:** UI **PT-BR** + i18n; mobile-first; acessibilidade; BRL; tz `America/Sao_Paulo`; datas ISO. **API estável/versionada**; webhooks onde aplicável.
- **Fora de escopo (Won't, fonte §27):** substituir PDV; emitir NF-e como ERP completo; contabilidade; RH; delivery próprio. **Integração sim; reconstruir não.**
- **Domínio essencial:** varejo alimentar BR; **perecíveis**; venda fracionada (kg/un/L); embalagem master→fardo→un; sazonalidade/datas comerciais BR; fornecedor com lead time; **ruptura vs excesso**; **perdas/shrinkage**; **CMV/margem**; PDV/ERP; fiado; multicanal. (Detalhe no fonte.)

## Ordem (pipeline)
Fases **0→13** em ordem; cada fase usa artefatos das anteriores. **MVP mínimo = Fases 0–11** (espelha fonte §5). Fases **12–13** incrementais.

### FASE 0 — Arquitetura & scaffolding
Objetivo, boundaries, pastas, convenções, auth, tenancy, observabilidade, CI, **definição de pronto**; esboço do modelo de dados; escolha de stack (ver acima). **Saída:** repo estruturado + README + testes verdes.

### FASE 1 — Modelo de dados (schema)
Tabelas core. **SKU** (fonte §MVP-1): nome, código interno, **EAN/GTIN**, código fornecedor, descrição, categoria, marca, fabricante, **NCM, CFOP, CEST, origem**, unidade, **embalagem/fator conversão**, custo, venda, margem, **mín/máx/reposição**, lote, validade, foto, status, **perecível**. Mais: tenant/empresa, loja, depósito, fornecedor, pedido compra, lote(L), **movimentação (ledger)**, saldo, usuário/perfil, auditoria. **Saída:** migrations + seeds + testes.

### FASE 2 — Núcleo de estoque (ledger + saldo + lote + FEFO)
**Ledger append-only**; saldos **atual/reservado/disponível/em trânsito/bloqueado** por SKU×loja×depósito×lote; **kardex**; atomicidade; idempotência; **FEFO/FIFO**; **bloqueio de lote**; recall; nunca saldo negativo indevido. **Saída:** serviço + testes de concorrência.

### FASE 3 — Movimentações
**Entrada:** compra, devolução cliente, ajuste +, transferência recebida. **Saída:** venda, **perda/quebra/validade**, devolução fornecedor, transferência enviada, consumo interno, ajuste −. Campos: data, responsável, motivo, documento, lote. **Transferência** entre lojas/depósitos (em trânsito). **Perdas/shrinkage com custo**. **Saída:** API + testes.

### FASE 4 — Entrada por NF-e
Importar **XML NF-e entrada**; conferir com pedido; **baixar**; **conciliar divergências**; mapear produto fornecedor↔SKU; fator de conversão; lote/validade da nota; apoio SPED/tributos. **Saída:** parser + conciliação + testes (XML real/fictício).

### FASE 5 — PDV/ERP sync
Receber vendas **em tempo real** (API/webhook/arquivo); **baixa automática**; mapeamento PDV↔SKU; **idempotência**; **offline-first + sincronização + resolução de conflito**; evitar divergência. **Não** substituir PDV. **Saída:** integração + testes.

### FASE 6 — Compras & reposição
**Ponto de pedido**; **mín/máx/reposição**; sugestão de compra; **lista de compras**; pedido ao fornecedor; recebimento (parcial); prazo/lead time; pedido mínimo; comparação fornecedor/preço; múltiplas listas de preço. **Saída:** módulo + testes.

### FASE 7 — Inventário
Contagem **total + cíclica/ABC**; **bloqueio** durante contagem; divergência; ajuste; histórico. **Saída:** módulo + testes.

### FASE 8 — Lote & validade (integra FASE 2)
Alertas **D-7/D-3/D-1**; **FEFO**; perda por validade; **recall**; bloqueio de lote; rastreabilidade; relatório. **Saída:** alertas + testes.

### FASE 9 — Multi-empresa/loja/depósito + RBAC + auditoria
**Multi-tenant**; multi-loja/depósito; visão consolidada; transferências; **RBAC** perfis/permissões + segregação de funções; **aprovações** (pedido/perda/ajuste); trilha de auditoria. **Saída:** módulo + testes.

### FASE 10 — Alertas
Mínimo/ruptura; validade; divergência; pedido pendente; reposição sugerida; canais **e-mail/WhatsApp/app**. **Saída:** módulo + testes.

### FASE 11 — Relatórios & dashboards
Saldo; movimentações/kardex; **ABC**; **CMV**; margem; perdas/shrinkage; ruptura; **giro/cobertura**; compras; fornecedor; **forecast vs realizado**; export **CSV/Excel/PDF**; dashboard rápido. **Saída:** módulo + testes.

### FASE 12 — Previsão v1 (forecast + reposição)  *(fonte §4)*
Por **SKU×loja**, janela configurável. **Prever:** demanda; sazonalidade semanal/anual; feriado/datas comerciais BR; promoção; tendência; ponto reposição; **safety stock**; cobertura(dias); lead time; **risco ruptura**; **risco perda validade**; sugestão compra (qtd/data/fornecedor); CMV/margem projetada; ABC dinâmica; **cold-start** (categoria); **forecast vs realizado + WMAPE/MASE + recalibração**.
**Métodos (pragmático):** **baseline sempre** (média móvel/exponencial; "não pior que baseline"); Holt-Winters/SARIMA/ETS; Prophet; regressão com variáveis externas; GBM (LightGBM/XGBoost) com volume; **quantile P50/P90**; Croston/TSB (intermitente); **backtesting rolling-origin**; reconciliação hierárquica; conformal; **fallback baseline**; retreino. (Itens IA = fonte §Should/Could.) **Saída:** serviço + backtesting + testes.

### FASE 13 — API pública + webhooks + QA
API **versionada** + docs + webhooks + SDK-ready. **QA final:** checklist MoSCoW (fonte §2/§3), testes (unit/integração/e2e), segurança/LGPD, performance, observabilidade, i18n. **Saída:** relatório + backlog restante.

## Backlog (não bloquear MVP; fonte §Should/Could §13–26)
Previsão avançada; app mobile (câmera/balança/offline); pricing real pós-imposto; histórico fornecedor; multicanal; conciliação fiscal SPED; aprovações; **IA** (anomalia, OCR nota, classificação, preço insumo, chat); marketplace; loyalty/CRM; **fiado digital** [hipótese]; geolocalização/roteirização; sustentabilidade. **Não** reconstruir PDV/fiscal/contabilidade/RH.

## Definição de pronto (por fase e geral)
Testes verdes; invariantes preservados; auditoria; sem regressão; docs; pendências listadas; **honestidade** (não inventar; **[hipótese]** sinalizada; reportar o que ficou faltando).
