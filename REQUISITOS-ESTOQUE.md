# SaaS de Gestão de Estoque para Mercados — Requisitos e Previsões

**Autor:** Liderança técnica de produto (seu papel definido na conversa)
**Base:** varejo alimentar real (mercados, minimercados, atacarejos, redes), principalmente Brasil
**Nota de honestidade:** não invento números de mercado. Não consegui verificar fontes externas agora; itens marcados como **[hipótese]** precisam de validação com dados reais (ABRAS, IBGE/Pesquisa Anual de Comércio, relatórios de fornecedores/PDV). Requisitos derivados de como o varejo alimentar opera de fato, não de conteúdo-alvo.

---

## 1. Análise de mercado — o que já existe

### 1.1 Operação real de um mercado
- Mix de produtos grande; **perecíveis** (hortifrúti, açougue, padaria, laticínios) com vida útil curta + não perecíveis + congelados.
- Venda **fracionada** (kg, unidade, caixa, pacote, litro); preço por kg; **embalagem múltipla** do fornecedor (caixa master → fardo → unidade).
- **Perdas** recorrentes: validade, quebra, roubo/furto, erro de inventário, dano no transporte.
- **Ruptura vs. excesso**: faltar produto perde venda; sobrar vira perda/abaixamento. Equilíbrio é o core do negócio.
- **Sazonalidade**: feriados e datas comerciais no Brasil (Carnaval, Páscoa, Dia das Mães, Festa Junina/São João, Dia dos Pais, Dia das Crianças, Black Friday, Natal, Ano Novo, volta às aulas, Fim de Ano); sazonalidade regional (calor → gelados; chuva/frio → itens quentes); safra (hortifrúti).
- **Fornecedores** com lead time variável, pedido mínimo, prazo de pagamento, entregas parciais, recall/saída de mercado de marcas.
- **PDV/ERP** já em uso; muitos mercados pequenos controlam em **planilha** ou papel; venda presencial + "fiado" (caderninho) em parte do mercado; multicanal emergente (WhatsApp, delivery, e-commerce).
- **Margem/CMV** sob pressão; precificação sensível a custo de insumo; promoções/relâmpago.

### 1.2 Regulação e conformidade (Brasil)
- **NF-e / NFC-e** emissão e recepção; **SPED Fiscal**; CFOP; ICMS/PIS/COFINS; regras de **substituição tributária**; diferimento; créditos; regimes (Simples Nacional, Lucro Presumido, Lucro Real).
- **Vigilância sanitária**, rastreabilidade, **lote**, **validade**, armazenamento de perecíveis; **ANP** (combustíveis); **INMETRO**; rotulagem.
- **LGPD** (dados de clientes/fornecedores); backup e auditoria.

### 1.3 O que o cliente compra hoje
- **ERP** integrado (ex.: TOTVS, Linx, Oracle Retail, SAP, Omie, ContaAzul, Bling, Sige...) — muitas vezes pesado/caro.
- **PDV** + módulo de estoque; **sistemas standalone** de estoque; **planilha** (Excel) ainda muito usado.
- **[hipótese]** mercado pequeno/médio é o ponto de entrada ideal para SaaS vertical barato; grande varejo exige integração enterprise.

---

## 2. Necessidades — Requisitos Funcionais

Priorização **MoSCoW**. **M**=deve ter (MVP), **S**=deve ter em seguida, **C**=bom ter, **W**=fora por ora.

### MVP (Must)
1. **Cadastro de produtos (SKU)**: nome, código interno, **código de barras (EAN/GTIN)**, código do fornecedor, descrição, categoria, marca, fabricante, NCM, CFOP, CEST, origem, unidade de medida, **embalagem/fator de conversão**, preço de custo, preço de venda, margem, **estoque mínimo/máximo/reposição**, **lote**, **validade**, foto, status, **perecível ou não**.
2. **Controle de estoque**: saldo atual, reservado, disponível, em trânsito, bloqueado; **kardex** (extrato de movimentações); estoque por loja/depósito.
3. **Movimentações**: **entrada** (compra, devolução de cliente, ajuste positivo, transferência recebida), **saída** (venda, **perda/quebra/validade**, devolução a fornecedor, transferência enviada, consumo interno, ajuste negativo), com data, responsável, motivo, documento.
4. **Entradas por NF-e**: importar XML de NF-e de entrada; conferir com pedido de compra; baixar estoque automaticamente; conciliar divergências.
5. **Integração com PDV/ERP**: receber vendas em tempo real (API/webhook/arquivo) e **dar baixa automática**; evitar divergência; mapear produtos.
6. **Compras / reposição**: sugestão de compra; pedido de compra ao fornecedor; recebimento; prazo; pedido mínimo; **lista de compras**; comparação de fornecedores/preço; reposição por ponto de pedido.
7. **Inventário**: contagem (total ou cíclica/ABC); divergência; ajuste; bloqueio durante contagem; histórico.
8. **Validade e lote**: alertas de vencimento (D-7/D-3/D-1), FIFO/FEFO; **perda por validade**; recall; bloqueio de lote.
9. **Multi-empresa / multi-loja / multi-depósito**: transferências; visão consolidada; **RBAC** (perfis e permissões; segregação de funções); auditoria de quem fez o quê.
10. **Alertas**: estoque mínimo/ruptura; validade; divergência; pedido pendente; reposição sugerida; notificação (e-mail/WhatsApp/app).
11. **Relatórios**: saldo; movimentações; curva **ABC**; **CMV**; margem; perdas; ruptura; **giro/cobertura**; compras; fornecedores; **previsão vs. realizado**; exportação (CSV/Excel/PDF); dashboards.
12. **Perdas & controle de shrinkage**: registrar quebra/roubo/validade; custo da perda; relatório.

### Should
13. **Previsão de demanda** (seção 4) e **reposição automática**.
14. **API pública + webhooks**; integração com PDV/ERP/fiscal; SDK.
15. **App mobile** (inventário com câmera/leitura de barras, **balança** integrada, offline-first); leitor de código de barras; etiquetagem.
16. **Pricing/precificação**: margem-alvo; reajuste por custo; promoções; preço sugerido; impostos; **margem real após impostos/taxas**.
17. **Fornecedores**: histórico; lead time médio; fill-rate; custo por SKU; múltiplas listas de preço; contrato; sazonalidade.
18. **Multicanal**: estoque sincronizado entre loja/e-commerce/delivery; reservas; canal.
19. **Conciliação fiscal**: SPED; NF-e/NFC-e; guia; resumo tributário (apoio, não substitui contador).
20. **Perfil por loja/time**: separação de almoxarifado, comprador, gerente, operador; aprovação de pedido/perda/ajuste.

### Could
21. **IA**: detecção de anomalia em perdas/divergências; classificação automática; OCR de nota; chat/assistente; previsão de preço de insumo; recomendação de mix.
22. **Marketplace de fornecedores**; pedido automático ao fornecedor.
23. **Loyalty/CRM** integrado; histórico de cliente (fiado).
24. **Fiado/caderninho** digital com controle de crédito (**[hipótese]** relevante no varejo informal).
25. **Geolocalização** de entregas; roteirização.
26. **Sustentabilidade**: perda evitada; desperdício; doação de vencidos.

### Won't (fora de escopo por ora)
27. Substituir o PDV; emitir NF-e como ERP completo; contabilidade; RH; delivery próprio. (Integração sim; reconstruir não.)

---

## 3. Requisitos Não Funcionais
- **Disponibilidade** alta; **backup** automático; recuperação; **multi-tenant** isolado.
- **Segurança**: TLS; criptografia; controle de acesso; auditoria; **LGPD**; segredos; rotação.
- **Performance**: dashboards rápidos; busca por código de barras instantânea; escala horizontal; cache.
- **Offline-first** em app/PDV; sincronização confiável; resolução de conflito.
- **Confiabilidade**: operações atômicas na baixa de estoque; **idempotência** de integrações; nunca saldo negativo indevido; trilha de auditoria.
- **Observabilidade**: logs, métricas, alertas.
- **i18n**; mobile-first; acessibilidade.
- **API** estável; versionamento; documentação.

---

## 4. Previsões

### 4.1 O que o sistema deve PREVER (features de previsão)
**Por SKU e por loja**, com janela configurável:
1. **Demanda futura** (unidades/kg vendidos) — série temporal.
2. **Sazonalidade** semanal/anual; efeito de **feriado/datas comerciais** (calendário Brasil); efeito de **promoção/relâmpago**; efeito de **clima**; regressão sobre variáveis externas.
3. **Tendência** de demanda e de preço de insumo.
4. **Ponto de reposição / safety stock / cobertura (dias)**; **lead time** do fornecedor.
5. **Risco de ruptura** (probabilidade de faltar) e **risco de perda por validade**.
6. **Sugestão de compra** (quantidade, data, fornecedor); **CMV projetado**; **margem projetada**; **preço sugerido**.
7. **Curva ABC** dinâmica; itens em queda/alta; **novos SKUs** (classe por categoria quando sem histórico); demanda multicanal.
8. **Forecast vs. realizado** + erro (MAPE/WMAPE) e recalibração contínua.

### 4.2 Métodos recomendados (pragmático)
- **Baseline** sempre: média móvel, média móvel ponderada, **suavização exponencial**; comparar contra baseline ("não pior que baseline").
- **Sazonal**: **Holt-Winters**, **SARIMA/ETS**; **Prophet** (feriados, sazonalidade); **regressão** com variáveis externas.
- **ML** quando há volume de dados: **gradient boosting** (LightGBM/XGBoost), **previsão probabilística/quantile** (P50/P90) para decidir safety stock.
- **SKUs intermitentes** (demanda esporádica): Croston/TSB; **cold-start** por categoria.
- **Backtesting** rolling-origin; métrica **WMAPE/MASE**; hierarquia de agregação (reconciliação bottom-up/top-down); **retreino** periódico.
- **Conformal prediction** para intervalos; **fallback** automático para baseline em caso de falha.

### 4.3 Minhas previsões de mercado (hipóteses a validar)
**[hipótese]** separadas de requisito verificável:
- SaaS vertical de estoque para varejo alimentar cresce; **previsão de demanda + reposição automática** vira diferencial competitivo e justifica preço.
- **Integração com PDV + NF-e** é gate de venda; quem não integra perde.
- **IA previsiva** (demanda, perdas, preço de insumo) torna-se esperada; mas **baseline simples + boa operação** vence IA mal calibrada.
- **Perdas/validade (shrinkage)** e **CMV** ganham peso com margem apertada; foco em reduzir desperdício.
- Pressão regulatória/fiscal aumenta (obrigações digitais); conformidade vira vantagem.
- **Mercado pequeno** prefere SaaS barato, fácil, mobile; **redes/atacarejo** exigem multicanal + API + scale; **online grocery/entrega** influencia estoque reservado.
- **Perecíveis** permanecem o ponto mais sensível; FEFO + validade + previsão curta é onde se ganha dinheiro.
- **[hipótese]** fiado digital e integração com fintech aparecem no varejo informal.
- Dados próprios do cliente + histórico viram ativo; previsão melhora com uso.

---

## 5. Sugestão de MVP (o que entregar primeiro)
1. Cadastro SKU + fornecedor + lote/validade.
2. Estoque + kardex + entrada/saída + perda + ajuste.
3. Integração PDV (baixa automática) + importação NF-e.
4. Estoque mínimo + alerta + lista de compras + pedido de compra + recebimento.
5. Inventário + curva ABC + CMV + perdas + dashboard.
6. Multi-loja + RBAC + auditoria.
7. **Previsão de demanda v1** (baseline + sazonalidade + feriados) + sugestão de reposição + forecast vs realizado.

---

## 6. O que eu preciso de você
Sua mensagem parece **cortada no final**: "...FAZ AS PREVISOES E **MANDA PARA O**".
Para concluir, me diga: **manda para o quê / quem?** Ex.: time de desenvolvimento, backlog/Jira, PRD, cliente, e-mail, documento, outro agente... Qual formato e destino? Assim eu entrego exatamente onde você precisa.
