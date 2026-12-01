import { PrismaClient } from '@prisma/client';

// Seed demo — NÃO inventa dado fiscal real (NCM/CFOP/CEST/origem/regime deixados vazios/TODO). LGPD.
const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.upsert({ where: { id: 'tenant_demo' }, create: { id: 'tenant_demo', name: 'Mercado Demo', active: true }, update: {} });
  await prisma.store.upsert({ where: { id: 'store_1' }, create: { id: 'store_1', tenantId: tenant.id, name: 'Loja Centro', active: true }, update: {} });
  await prisma.warehouse.upsert({ where: { id: 'wh_1' }, create: { id: 'wh_1', tenantId: tenant.id, storeId: 'store_1', name: 'Depósito', active: true }, update: {} });
  await prisma.sku.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'ARROZ-5' } },
    create: {
      id: 'sku_arroz', tenantId: tenant.id, code: 'ARROZ-5', name: 'Arroz Branco 5kg', category: 'Mercearia', unit: 'un', baseUnit: 'kg',
      packaging: [{ unit: 'un', baseUnit: 'kg', factor: '5', level: 1 }], cost: '18.50', price: '24.90', minStock: '10', maxStock: '200', reorderPoint: '20', reorderQty: '50',
      lotTracked: false, perishable: false, status: 'active', // NCM/CFOP/CEST/origem: preencher dados reais; NÃO inventar.
    },
    update: {},
  });
  console.log('seed ok');
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
