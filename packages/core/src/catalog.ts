import { D, type DecimalInput, type Money, type Qty, mul } from './money.js';

// Cadastro de produtos (SKU) + embalagem/fator de conversão + fornecedor. Fonte §MVP-1/§Should-17.
// Regulação Brasil: NCM/CFOP/CEST/origem CAPTURADOS, não validados como emissão fiscal. Não inventar fato fiscal.

export type Unit =
  | 'un' | 'kg' | 'g' | 'L' | 'mL' | 'cx' | 'fardo' | 'pacote' | 'pct'
  | 'dz' | 'par' | 'rolo' | 'bandeja' | 'kg_c' | 'un_c'; // base + embalagens

export type SkuStatus = 'active' | 'inactive' | 'discontinued' | 'blocked';

export interface Packaging {
  unit: Unit; // ex.: 'cx' (master), 'fardo', 'un'
  baseUnit: Unit; // unidade base do SKU
  factor: Qty; // quantas unidades base por embalagem (fator de conversão). master→fardo→un encadeado por níveis.
  ean?: string; // EAN/GTIN da embalagem
  level?: number; // 0=base,1=fardo,2=master...
}

export interface Sku {
  id: string;
  tenantId: string;
  code: string; // código interno
  ean?: string; // EAN/GTIN
  supplierCode?: string; // código do fornecedor (principal)
  name: string;
  description?: string;
  category?: string;
  brand?: string;
  manufacturer?: string;
  ncm?: string; // NCM capturado
  cfop?: string; // CFOP capturado
  cest?: string; // CEST capturado
  origin?: string; // origem (0..8) capturada
  unit: Unit; // unidade de medida
  baseUnit: Unit; // unidade base (kg/un/L...)
  packaging: Packaging[]; // embalagens com fator
  cost: Money; // preço de custo (base unit)
  price: Money; // preço de venda (base unit)
  margin?: Qty; // margem % (derivável)
  minStock: Qty; // estoque mínimo (base)
  maxStock: Qty; // estoque máximo (base)
  reorderPoint: Qty; // ponto de reposição (base)
  reorderQty?: Qty; // quantidade de reposição (base)
  lotTracked: boolean; // controla lote
  perishable: boolean; // perecível
  photoUrl?: string;
  status: SkuStatus;
}

export type SupplierId = string;

export interface Supplier {
  id: SupplierId;
  tenantId: string;
  name: string;
  cnpj?: string;
  active: boolean;
  leadTimeDays: number; // prazo/lead time
  minOrder?: Qty; // pedido mínimo (base ou valor, ver priceList)
  minOrderValue?: Money;
  paymentTermsDays?: number; // prazo de pagamento
  fillRate?: number; // histórico (0..1) [hipótese/derivado de dados reais]
  avgLeadTimeDays?: number; // lead time médio observado
  seasonalityNote?: string;
}

export interface SupplierSku {
  skuId: string;
  supplierId: SupplierId;
  supplierCode?: string;
  ean?: string;
  packageFactor: Qty; // fator de conversão fornecedor→base
  price: Money; // custo do fornecedor (por embalagem fornecedor)
  leadTimeDays?: number;
  minOrder?: Qty;
  priceList?: string; // múltiplas listas de preço
  priceListVersion?: string;
}

/** Converte quantidade de uma embalagem para unidade base usando fator. Sem float. */
export function toBaseQty(qtyIn: DecimalInput, factor: DecimalInput): Qty {
  return mul(qtyIn, factor);
}

/** Resolve fator de conversão para `unit` a partir das embalagens do SKU. Base=1. */
export function packagingFactor(sku: Pick<Sku, 'baseUnit' | 'packaging'>, unit: Unit): Qty {
  if (unit === sku.baseUnit) return D(1);
  const pkg = sku.packaging.find((p) => p.unit === unit);
  if (!pkg) throw new Error(`embalagem desconhecida '${unit}' para SKU`);
  return pkg.factor;
}

/** Custo/margem derivados. */
export function skuMarginPct(sku: Pick<Sku, 'cost' | 'price'>): Qty | null {
  const price = D(sku.price);
  if (price.isZero()) return null;
  return D(1).minus(D(sku.cost).div(price)).times(100);
}
