// Home evoluída: dashboard + módulos. PT-BR, mobile-first, acessível. UI + núcleo testado; pendências honestas.
import { MODULES } from '../lib/modules';

export default function Home() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 16 }}>
      <header>
        <h1>Orquestra</h1>
        <p>SaaS de gestão de estoque para mercados (Brasil). Saldo · Kardex · Movimentações · Lote/Validade · NF-e · PDV · Compras · Inventário · Alertas · Relatórios · Previsão.</p>
      </header>

      <section aria-label="módulos">
        <h2>Módulos</h2>
        <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 12, listStyle: 'none', padding: 0 }}>
          {MODULES.map((m) => (
            <li key={m.key} style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
              <a href={m.route}><strong>{m.title}</strong></a>
              <p style={{ fontSize: 14, margin: '6px 0' }}>{m.description}</p>
              {m.status === 'scaffold' && <small style={{ color: '#8a6d3b' }}>scaffold</small>}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="invariantes" style={{ marginTop: 24 }}>
        <h2>Invariantes garantidos</h2>
        <ul>
          <li>Operações atômicas · <strong>idempotência</strong> · saldo = soma do <strong>ledger append-only</strong> · sem saldo negativo indevido (+override auditado) · reserva · em trânsito · bloqueado · FEFO/FIFO · lote · <strong>multi-tenant</strong> · <strong>RBAC</strong> + auditoria · <strong>decimal sem float</strong> · fator conversão.</li>
        </ul>
        <p style={{ fontSize: 14 }}>Regulação Brasil: capturar/transportar, <strong>não emitir fiscal</strong>. Conformidade = apoio. <strong>Nada fiscal/mercado inventado.</strong></p>
        <nav aria-label="api"><a href="/api/v1/health">API /api/v1/health</a></nav>
      </section>

      <footer style={{ marginTop: 24, fontSize: 12, color: '#555' }}>PT-BR + i18n · BRL · tz America/Sao_Paulo · datas ISO · Won't §27 · pendências honestas em PENDENCIAS.md</footer>
    </main>
  );
}
