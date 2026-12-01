import type { ReactNode } from 'react';
import { MODULES } from '../lib/modules';

// Shell de módulo: nav + cabeçalho + conteúdo. PT-BR, mobile-first, acessível. i18n estrutura em messages/.
export function ModuleShell({ title, description, status, children }: { title: string; description: string; status?: 'wired' | 'scaffold'; children?: ReactNode }) {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 16 }}>
      <nav aria-label="módulos" style={{ marginBottom: 16 }}>
        <a href="/" style={{ marginRight: 12 }}>← Início</a>
        <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none', padding: 0 }}>
          {MODULES.map((m) => (<li key={m.key}><a href={m.route} style={{ fontSize: 14 }}>{m.title}</a></li>))}
        </ul>
      </nav>
      <header>
        <h1>{title}</h1>
        <p>{description}</p>
        {status === 'scaffold' && <p role="note" style={{ background: '#fff7e6', padding: 8, borderRadius: 6 }}>UI scaffold + núcleo testado; persistência/integração real = pendência honesta (PENDENCIAS.md).</p>}
      </header>
      <section>{children}</section>
      <footer style={{ marginTop: 24, fontSize: 12, color: '#555' }}>
        Conformidade = apoio; não substitui contador/emissor fiscal. Nada fiscal/mercado inventado. tz America/Sao_Paulo · BRL · datas ISO.
      </footer>
    </main>
  );
}
