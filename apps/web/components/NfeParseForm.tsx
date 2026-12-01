'use client';
import { useState } from 'react';

// NF-e CAPTURA (não emissão): cola XML NF-e → parse. Conciliação com pedido = pendência na UI; núcleo reconcileNfe testado.
export function NfeParseForm() {
  const [xml, setXml] = useState(''); const [result, setResult] = useState<unknown>(null); const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    try {
      const r = await fetch('/api/v1/nfe/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ xml }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'erro'); setResult(j);
    } catch (e2) { setErr((e2 as Error).message); }
  }
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8 }}>
      <label>XML NF-e (entrada)<textarea value={xml} onChange={(e) => setXml(e.target.value)} rows={10} placeholder="<nfeProc>..." required style={{ width: '100%' }} /></label>
      <button type="submit">Importar / conciliar (captura)</button>
      {err && <p role="alert" style={{ color: 'crimson' }}>{err}</p>}
      {result != null && <pre aria-label="nfe" style={{ background: '#f4f4f4', padding: 8 }}>{JSON.stringify(result, null, 2)}</pre>}
    </form>
  );
}
