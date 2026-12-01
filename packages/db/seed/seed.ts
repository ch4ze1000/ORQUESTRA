// Seed mínimo (exemplo) — NÃO inventa dado fiscal real. Para PostgreSQL vivo.
// NÃO usar em produção com dados sensíveis. LGPD.
export const seed = {
  tenant: { id: 'tenant_demo', name: 'Mercado Demo', active: true },
  store: { id: 'store_1', tenantId: 'tenant_demo', name: 'Loja Centro', active: true },
  warehouse: { id: 'wh_1', tenantId: 'tenant_demo', storeId: 'store_1', name: 'Depósito', active: true },
  skus: [
    {
      id: 'sku_arroz', tenantId: 'tenant_demo', code: 'ARROZ-5', name: 'Arroz Branco 5kg', category: 'Mercearia',
      unit: 'un', baseUnit: 'kg', packaging: [{ unit: 'un', baseUnit: 'kg', factor: '5', level: 1 }],
      cost: '18.50', price: '24.90', minStock: '10', maxStock: '200', reorderPoint: '20', reorderQty: '50',
      lotTracked: false, perishable: false, status: 'active',
      // NCM/CFOP/CEST/origem: preencher com dados reais; NÃO inventar. (TODO fiscal)
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  // Em produção: usar PrismaClient para inserir. Aqui só exporta objeto para inspeção/teste.
  console.log(JSON.stringify(seed, null, 2));
}
