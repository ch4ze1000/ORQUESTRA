'use client';
import { useState } from 'react';

// Movimentações: POST /api/v1/movements. idempotencyKey obrigatória. decimal string (sem float).
const KINDS = ['opening_in','purchase_in','customer_return_in','adjust_in','transfer_in','sale_out','loss_breakage','loss_expired','loss_theft','loss_other','supplier_return_out','transfer_out','internal_consumption','adjust_out'];

export function MovementForm() {
  const [f, setF] = useState({ tenantId: 'tenant_demo', kind: 'purchase_in', skuId: 'sku_arroz', storeId: 'store_1', warehouseId: 'wh_1', lotId: '', qty: '1', packagingFactor: '1', cost: '', reason: '', document: '', responsible: '', idempotencyKey: '' });
  const [result, setResult] = useState<unknown>(null); const [err, setErr] = useState<string | null>(null); const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setErr(null);
    try {
      const body = { ...f, lotId: f.lotId || null, packagingFactor: f.packagingFactor || '1', ...(f.cost ? { cost: f.cost } : {}), actorId: f.responsible || 'web' };
      const r = await fetch('/api/v1/movements', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'erro'); setResult(j);
    } catch (e2) { setErr((e2 as Error).message); } finally { setLoading(false); }
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
      <label>Tipo<select value={f.kind} onChange={set('kind')}>{KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
      {(['tenantId','skuId','storeId','warehouseId'] as const).map((k) => (<label key={k}>{k}<input value={f[k]} onChange={set(k)} required /></label>))}
      <label>Lote (opcional)<input value={f.lotId} onChange={set('lotId')} /></label>
      <label>Quantidade (decimal, sem float)<input value={f.qty} onChange={set('qty')} required inputMode="decimal" /></label>
      <label>Fator de conversão<input value={f.packagingFactor} onChange={set('packagingFactor')} inputMode="decimal" /></label>
      <label>Custo unitário base (opcional)<input value={f.cost} onChange={set('cost')} inputMode="decimal" /></label>
      <label>Responsável<input value={f.responsible} onChange={set('responsible')} required /></label>
      <label>Motivo<input value={f.reason} onChange={set('reason')} /></label>
      <label>Documento<input value={f.document} onChange={set('document')} /></label>
      <label>idempotencyKey (obrigatória)<input value={f.idempotencyKey} onChange={set('idempotencyKey')} required /></label>
      <button type="submit" disabled={loading}>{loading ? 'Enviando…' : 'Registrar movimentação'}</button>
      {err && <p role="alert" style={{ color: 'crimson' }}>{err}</p>}
      {result != null && <pre aria-label="resultado" style={{ background: '#f4f4f4', padding: 8 }}>{JSON.stringify(result, null, 2)}</pre>}
    </form>
  );
}
