import { newId } from './ids.js';
import { AuditLog } from './audit.js';
import type { Actor, Permission } from './tenancy.js';
import { assertPermission, assertSegregation } from './tenancy.js';

// Aprovações (Fase 9): pedido/perda/ajuste; segregação de funções. Fonte §Should-20.
export type ApprovalKind = 'purchase' | 'loss' | 'adjust' | 'transfer' | 'inventory';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface Approval {
  id: string; tenantId: string; kind: ApprovalKind; entityId: string;
  requestedBy: string; requestedAt: string; status: ApprovalStatus; approvedBy?: string; decidedAt?: string; reason?: string;
}

const KIND_PERMISSION: Record<ApprovalKind, Permission> = {
  purchase: 'purchase.approve', loss: 'loss.approve', adjust: 'stock.adjust', transfer: 'stock.transfer', inventory: 'inventory.approve',
};

export class ApprovalService {
  private items: Approval[] = [];
  constructor(readonly audit: AuditLog = new AuditLog()) {}

  request(kind: ApprovalKind, entityId: string, requestedBy: Actor): Approval {
    const a: Approval = { id: newId('apr'), tenantId: requestedBy.tenantId, kind, entityId, requestedBy: requestedBy.id, requestedAt: new Date().toISOString(), status: 'pending' };
    this.items.push(a);
    this.audit.record({ tenantId: a.tenantId, actorId: requestedBy.id, action: 'approval.request', entity: 'approval', entityId: a.id, after: { ...a } });
    return { ...a };
  }

  approve(id: string, approver: Actor, reason?: string): Approval {
    const a = this.mustFind(id);
    assertPermission(approver, KIND_PERMISSION[a.kind]);
    assertSegregation(a.requestedBy, approver.id); // segregação de funções
    a.status = 'approved'; a.approvedBy = approver.id; a.decidedAt = new Date().toISOString(); if (reason) a.reason = reason;
    this.audit.record({ tenantId: a.tenantId, actorId: approver.id, action: 'approval.approved', entity: 'approval', entityId: a.id, after: { ...a } });
    return { ...a };
  }

  reject(id: string, approver: Actor, reason?: string): Approval {
    const a = this.mustFind(id);
    assertPermission(approver, KIND_PERMISSION[a.kind]);
    a.status = 'rejected'; a.approvedBy = approver.id; a.decidedAt = new Date().toISOString(); if (reason) a.reason = reason;
    this.audit.record({ tenantId: a.tenantId, actorId: approver.id, action: 'approval.rejected', entity: 'approval', entityId: a.id, after: { ...a } });
    return { ...a };
  }

  list(tenantId: string): Approval[] { return this.items.filter((a) => a.tenantId === tenantId).map((a) => ({ ...a })); }
  private mustFind(id: string): Approval { const a = this.items.find((x) => x.id === id); if (!a) throw new Error(`aprovação não encontrada: ${id}`); return a; }
}
