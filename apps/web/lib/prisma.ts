import { PrismaClient } from '@prisma/client';

// Singleton Prisma. PostgreSQL. Segredos fora do código (DATABASE_URL). TLS em prod. LGPD.
// Neste ambiente sem PostgreSQL vivo, conexão só ocorre em runtime quando PERSISTENCE=prisma + DATABASE_URL.
declare global { var __orquestraPrisma: PrismaClient | undefined; }

export function getPrisma(): PrismaClient {
  if (!globalThis.__orquestraPrisma) {
    globalThis.__orquestraPrisma = new PrismaClient({ log: process.env['NODE_ENV'] === 'development' ? ['warn', 'error'] : ['error'] });
  }
  return globalThis.__orquestraPrisma;
}

export function prismaConfigured(): boolean {
  return Boolean(process.env['DATABASE_URL']) && (process.env['PERSISTENCE'] ?? 'prisma') === 'prisma';
}
