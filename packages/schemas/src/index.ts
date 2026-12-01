import { z } from 'zod';

// Zod validation na borda (API). Dinheiro/quantidade como string decimal (sem float). Fonte invariantes.
export const DecimalString = z.string().regex(/^-?\d+(\.\d+)?$/, 'decimal inválido (use string, sem float)');
// sinal/valor verificado em string, SEM converter para Number (sem float); '-0' não é negativo.
const isNegative = (s: string): boolean => s.startsWith('-') && /[1-9]/.test(s);
const hasNonZeroDigit = (s: string): boolean => /[1-9]/.test(s);
export const PositiveDecimal = DecimalString.refine((s) => !isNegative(s) && hasNonZeroDigit(s), 'deve ser > 0');
export const NonNegativeDecimal = DecimalString.refine((s) => !isNegative(s), 'deve ser >= 0');
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/, 'data ISO inválida');
export const Unit = z.enum(['un','kg','g','L','mL','cx','fardo','pacote','pct','dz','par','rolo','bandeja','kg_c','un_c']);

export const PackagingSchema = z.object({ unit: Unit, baseUnit: Unit, factor: PositiveDecimal, ean: z.string().optional(), level: z.number().int().optional() });

export const SkuSchema = z.object({
  id: z.string(), tenantId: z.string(), code: z.string().min(1), ean: z.string().optional(), supplierCode: z.string().optional(),
  name: z.string().min(1), description: z.string().optional(), category: z.string().optional(), brand: z.string().optional(), manufacturer: z.string().optional(),
  ncm: z.string().optional(), cfop: z.string().optional(), cest: z.string().optional(), origin: z.string().optional(),
  unit: Unit, baseUnit: Unit, packaging: z.array(PackagingSchema).default([]),
  cost: NonNegativeDecimal, price: NonNegativeDecimal, margin: DecimalString.optional(),
  minStock: NonNegativeDecimal, maxStock: NonNegativeDecimal, reorderPoint: NonNegativeDecimal, reorderQty: NonNegativeDecimal.optional(),
  lotTracked: z.boolean(), perishable: z.boolean(), photoUrl: z.string().url().optional(),
  status: z.enum(['active','inactive','discontinued','blocked']),
});

export const MovementKind = z.enum([
  'opening_in','purchase_in','customer_return_in','adjust_in','transfer_in',
  'sale_out','loss_breakage','loss_expired','loss_theft','loss_other','supplier_return_out','transfer_out','internal_consumption','adjust_out',
]);

export const ApplyMovementSchema = z.object({
  tenantId: z.string(), kind: MovementKind, skuId: z.string(), storeId: z.string(), warehouseId: z.string(), lotId: z.string().nullable().optional(),
  qty: PositiveDecimal, unit: Unit.optional(), packagingFactor: PositiveDecimal.optional(), cost: NonNegativeDecimal.optional(),
  reason: z.string().optional(), document: z.string().optional(), responsible: z.string().min(1), actorId: z.string().min(1),
  occurredAt: IsoDate.optional(), idempotencyKey: z.string().min(1).max(255), meta: z.record(z.unknown()).optional(), allowNegative: z.boolean().optional(),
});

export const TransferSchema = z.object({
  tenantId: z.string(), skuId: z.string(), fromStoreId: z.string(), fromWarehouseId: z.string(), toStoreId: z.string(), toWarehouseId: z.string(),
  lotId: z.string().nullable().optional(), qty: PositiveDecimal, unit: Unit.optional(), packagingFactor: PositiveDecimal.optional(),
  responsible: z.string().min(1), actorId: z.string().min(1), occurredAt: IsoDate.optional(), document: z.string().optional(), reason: z.string().optional(), idempotencyKey: z.string().min(1).max(255),
});

export const PdvSaleEventSchema = z.object({
  source: z.string().min(1), eventId: z.string().min(1), tenantId: z.string(), storeId: z.string(), warehouseId: z.string(),
  soldAt: IsoDate, operator: z.string().optional(),
  items: z.array(z.object({ pdvCode: z.string().min(1), qty: PositiveDecimal, unitPrice: DecimalString.optional() })).min(1),
});

export const BatchSchema = z.object({
  id: z.string(), tenantId: z.string(), skuId: z.string(), storeId: z.string(), warehouseId: z.string(), code: z.string().min(1),
  manufacturedAt: IsoDate.optional(), expiresAt: IsoDate.optional(), receivedAt: IsoDate, blocked: z.boolean(), blockReason: z.string().optional(),
  recall: z.boolean().optional(), supplierId: z.string().optional(), supplierBatchCode: z.string().optional(), nfeKey: z.string().optional(), quantity: NonNegativeDecimal,
});

export type Sku = z.infer<typeof SkuSchema>;
export type ApplyMovement = z.infer<typeof ApplyMovementSchema>;
