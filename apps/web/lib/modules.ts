// Registro de módulos da UI (PT-BR). Rotas em apps/web/app/[module]/page.tsx.
export interface ModuleDef { key: string; title: string; route: string; description: string; api?: string; status: 'wired' | 'scaffold'; }

export const MODULES: ModuleDef[] = [
  { key: 'saldo', title: 'Saldo', route: '/saldo', description: 'Saldo atual / reservado / disponível / em trânsito / bloqueado por SKU×loja×depósito×lote.', api: '/api/v1/stock', status: 'wired' },
  { key: 'kardex', title: 'Kardex', route: '/kardex', description: 'Extrato append-only de movimentações com saldo corrente.', api: '/api/v1/kardex', status: 'wired' },
  { key: 'movimentacoes', title: 'Movimentações', route: '/movimentacoes', description: 'Entrada/saída, perda/shrinkage, ajuste, transferência em trânsito.', api: '/api/v1/movements', status: 'wired' },
  { key: 'lotes', title: 'Lote & Validade', route: '/lotes', description: 'Lote, validade, alertas D-7/D-3/D-1, FEFO, bloqueio, recall, rastreabilidade.', status: 'scaffold' },
  { key: 'nfe', title: 'NF-e (captura)', route: '/nfe', description: 'Importar XML NF-e entrada, conferir com pedido, baixar, conciliar divergências. Captura, não emissão.', api: '/api/v1/nfe/parse', status: 'wired' },
  { key: 'pdv', title: 'PDV', route: '/pdv', description: 'Vendas em tempo real, baixa automática, mapeamento PDV↔SKU, idempotência, offline-first.', api: '/api/v1/webhooks/pdv', status: 'wired' },
  { key: 'compras', title: 'Compras', route: '/compras', description: 'Ponto de pedido, sugestão, pedido ao fornecedor, recebimento parcial, comparação fornecedor.', status: 'scaffold' },
  { key: 'inventario', title: 'Inventário', route: '/inventario', description: 'Contagem total + cíclica/ABC, bloqueio, divergência, ajuste, histórico.', status: 'scaffold' },
  { key: 'alertas', title: 'Alertas', route: '/alertas', description: 'Mínimo/ruptura, validade, divergência, pedido pendente, reposição; e-mail/WhatsApp/app.', api: '/api/v1/alerts', status: 'wired' },
  { key: 'relatorios', title: 'Relatórios', route: '/relatorios', description: 'Saldo, kardex, ABC, CMV, margem, perdas, ruptura, giro/cobertura, compras, fornecedor, previsão vs realizado, CSV.', api: '/api/v1/reports', status: 'wired' },
  { key: 'previsao', title: 'Previsão', route: '/previsao', description: 'Previsão v1 SKU×loja: demanda, sazonalidade BR, promoção, tendência, reposição, risco, sugestão, WMAPE/MASE, cold-start, fallback.', api: '/api/v1/forecast', status: 'wired' },
];

export const MODULE_KEYS = MODULES.map((m) => m.key);
