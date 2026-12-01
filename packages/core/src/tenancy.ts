// Multi-tenant isolado + multi-loja/depósito + RBAC + segregação de funções + aprovações.
// Fonte §MVP-9 + §Should-20 + Invariantes. 
export type TenantId = string;
export type StoreId = string;
export type WarehouseId = string;

export interface Tenant { id: TenantId; name: string; cnpj?: string; regime?: TaxRegime; active: boolean; }
export interface Store { id: StoreId; tenantId: TenantId; name: string; active: boolean; }
export interface Warehouse { id: WarehouseId; tenantId: TenantId; storeId?: StoreId; name: string; active: boolean; }

// Regime tributário: CAPTURAR/TRANSPORTAR, não emitir. Conformidade = apoio. (não inventar fato fiscal)
export type TaxRegime = 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'mei' | 'unknown';

export type Role =
  | 'admin' // acesso total ao tenant
  | 'gerente'
  | 'almoxarife' // separação de almoxarifado
  | 'comprador'
  | 'operador'
  | 'aprovador' // segregação: aprova pedido/perda/ajuste
  | 'visualizador';

export const ROLES: readonly Role[] = ['admin', 'gerente', 'almoxarife', 'comprador', 'operador', 'aprovador', 'visualizador'];

export type Permission =
  | 'catalog.read' | 'catalog.write'
  | 'stock.read' | 'stock.move' | 'stock.adjust' | 'stock.transfer' | 'stock.block'
  | 'movement.read' | 'movement.create'
  | 'loss.create' | 'loss.approve'
  | 'nfe.import'
  | 'pdv.sync'
  | 'purchase.read' | 'purchase.create' | 'purchase.receive' | 'purchase.approve'
  | 'inventory.read' | 'inventory.count' | 'inventory.adjust' | 'inventory.approve'
  | 'report.read' | 'report.export'
  | 'forecast.read'
  | 'alert.read'
  | 'tenant.admin' | 'rbac.admin' | 'audit.read'
  | 'webhook.manage' | 'apikey.manage';

export const PERMISSIONS: readonly Permission[] = [
  'catalog.read','catalog.write','stock.read','stock.move','stock.adjust','stock.transfer','stock.block',
  'movement.read','movement.create','loss.create','loss.approve','nfe.import','pdv.sync','purchase.read',
  'purchase.create','purchase.receive','purchase.approve','inventory.read','inventory.count','inventory.adjust',
  'inventory.approve','report.read','report.export','forecast.read','alert.read','tenant.admin','rbac.admin',
  'audit.read','webhook.manage','apikey.manage',
];

const ALL: readonly Permission[] = PERMISSIONS;
const VIEWER: readonly Permission[] = ['catalog.read','stock.read','movement.read','inventory.read','report.read','alert.read','forecast.read','purchase.read'];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  admin: new Set(ALL),
  gerente: new Set(ALL.filter((p) => p !== 'rbac.admin')),
  almoxarife: new Set<Permission>([
    'catalog.read','stock.read','stock.move','stock.transfer','stock.block','movement.read','movement.create',
    'loss.create','nfe.import','inventory.read','inventory.count','inventory.adjust','alert.read','report.read',
  ]),
  comprador: new Set<Permission>([
    'catalog.read','stock.read','movement.read','purchase.read','purchase.create','purchase.receive','alert.read','report.read','forecast.read',
  ]),
  operador: new Set<Permission>(['catalog.read','stock.read','stock.move','movement.read','movement.create','loss.create','inventory.count','alert.read']),
  aprovador: new Set<Permission>(VIEWER.concat(['loss.approve','purchase.approve','inventory.approve','stock.adjust'])),
  visualizador: new Set<Permission>(VIEWER),
};

export interface Actor {
  id: string;
  tenantId: TenantId;
  name: string;
  roles: Role[];
  storeScope?: StoreId[]; // vazio/undefined = todas as lojas do tenant
  warehouseScope?: WarehouseId[];
}

export class AuthorizationError extends Error {
  constructor(message: string) { super(message); this.name = 'AuthorizationError'; }
}

/** Multi-tenant isolado: nunca cruzar tenant. */
export function assertTenant(actor: Actor, tenantId: TenantId): void {
  if (actor.tenantId !== tenantId) throw new AuthorizationError(`acesso cross-tenant negado (${actor.tenantId} != ${tenantId})`);
}

export function permissionsOf(actor: Actor): Set<Permission> {
  const set = new Set<Permission>();
  for (const r of actor.roles) for (const p of ROLE_PERMISSIONS[r] ?? []) set.add(p);
  return set;
}

export function can(actor: Actor, perm: Permission): boolean {
  return permissionsOf(actor).has(perm);
}

export function assertPermission(actor: Actor, perm: Permission): void {
  if (!can(actor, perm)) throw new AuthorizationError(`permissão negada: ${perm}`);
}

export function assertStoreScope(actor: Actor, storeId: StoreId): void {
  if (actor.storeScope && actor.storeScope.length > 0 && !actor.storeScope.includes(storeId)) {
    throw new AuthorizationError(`loja fora do escopo do usuário: ${storeId}`);
  }
}

/** Segregação de funções: quem cria não pode ser o mesmo que aprova. */
export function assertSegregation(requestedBy: string, approvedBy: string): void {
  if (requestedBy === approvedBy) throw new AuthorizationError('segregação de funções: solicitante não pode aprovar o próprio pedido');
}
