// UI PT-BR + i18n (messages/), mobile-first, acessibilidade. Shell inicial; módulos das Fases ligam à API /api/v1.
export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <h1>Orquestra</h1>
      <p>SaaS de gestão de estoque para mercados (Brasil).</p>
      <p lang="pt-BR">Saldo · Kardex · Movimentações · Lote/Validade · NF-e · PDV · Compras · Inventário · Alertas · Relatórios · Previsão.</p>
      <nav aria-label="módulos">
        <ul>
          <li><a href="/api/v1/health">API /api/v1/health</a></li>
        </ul>
      </nav>
      <small>Conformidade = apoio; não substitui contador/emissor fiscal. Dados fiscais não inventados.</small>
    </main>
  );
}
