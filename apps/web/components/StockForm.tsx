'use client';
import { useState } from 'react';

// Saldo: consulta /api/v1/stock. Mostra atual/reservado/disponível/em trânsito/bloqueado.
export function StockForm() {
  const [f, setF] = useState({ tenantId: 'tenant_demo', skuId: 'sku_arroz', storeId: 'store_1', warehouseId: 'wh_1' });
  const [result, setResult] = useState<unknown>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function query(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setErr(null);
    try {
      const qs = new URLSearchParams(f).toString();
      const r = await fetch(`/api/v1/stock?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'erro');
      setResult(j);
    } catch (e2) { setErr((e2 as Error).message); } finally { setLoading(false); }
  }

  return (
    <form onSubmit={query} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
      {(['tenantId', 'skuId', 'storeId', 'warehouseId'] as const).map((k) => (
        <label key={k}>{k}<input value={f[k]} onChange={set(k)} required style={{ width: '100%' }} /></label>
      ))}
      <button type="submit" disabled={loading}>{loading ? 'Consultando…' : 'Consultar saldo'}</button>
      {err && <p role="alert" style={{ color: 'crimson' }}>{err}</p>}
      {result != null && <pre aria-label="saldo" style={{ background: '#f4f4f4', padding: 8 }}>{JSON.stringify(result, null, 2)}</pre>}
    </form>
  );
}
