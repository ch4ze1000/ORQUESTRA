import { newId } from './ids.js';

// Auditoria: quem/quando/o quê. Trilha append-only. Fonte §3 + Invariantes.
export interface AuditEvent {
  id: string;
  tenantId: string;
  actorId: string;
  action: string; // ex.: 'movement.apply', 'lot.block', 'approval.grant'
  entity: string; // ex.: 'movement', 'lot', 'po'
  entityId: string;
  before?: unknown;
  after?: unknown;
  at: string; // ISO 8601 (America/Sao_Paulo na borda; armazenamos UTC ISO)
  ip?: string;
  meta?: Record<string, unknown>;
}

export class AuditLog {
  private events: AuditEvent[] = [];

  record(e: Omit<AuditEvent, 'id' | 'at'> & { at?: string }): AuditEvent {
    const event: AuditEvent = {
      id: newId('audit'),
      tenantId: e.tenantId,
      actorId: e.actorId,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      ...(e.before !== undefined ? { before: e.before } : {}),
      ...(e.after !== undefined ? { after: e.after } : {}),
      at: e.at ?? new Date().toISOString(),
      ...(e.ip !== undefined ? { ip: e.ip } : {}),
      ...(e.meta !== undefined ? { meta: e.meta } : {}),
    };
    this.events.push(event);
    return event;
  }

  /** Append-only: retorna cópia; nunca expor mutação interna. */
  all(tenantId?: string): AuditEvent[] {
    const list = tenantId ? this.events.filter((e) => e.tenantId === tenantId) : this.events;
    return list.map((e) => ({ ...e }));
  }

  forEntity(tenantId: string, entity: string, entityId: string): AuditEvent[] {
    return this.all(tenantId).filter((e) => e.entity === entity && e.entityId === entityId);
  }
}
