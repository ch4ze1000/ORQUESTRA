import type { ReactNode } from 'react';

export const metadata = { title: 'Orquestra — Gestão de Estoque', description: 'SaaS de gestão de estoque para mercados (Brasil).' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#fafafa', color: '#111' }}>{children}</body>
    </html>
  );
}
