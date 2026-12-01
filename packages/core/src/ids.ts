let counter = 0;

/** ID determinístico-amigável para testes; em produção trocar por uuid v7/cuid. */
export function newId(prefix = 'id'): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}_${rand}`;
}

/** Chave de idempotência normalizada. */
export function normalizeIdempotencyKey(k: string): string {
  const s = k.trim();
  if (s.length === 0) throw new Error('idempotencyKey vazia');
  if (s.length > 255) throw new Error('idempotencyKey muito longa');
  return s;
}
