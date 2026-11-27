import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

function resolveDatabaseUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl) {
    if (envUrl.startsWith('file:./') || envUrl.startsWith('file:../')) {
      const rel = envUrl.slice('file:'.length);
      const abs = path.resolve(process.cwd(), 'prisma', rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      return `file:${abs.replace(/\\/g, '/')}`;
    }
    if (envUrl.startsWith('file:')) {
      const filePart = envUrl.slice('file:'.length);
      if (filePart && !filePart.startsWith(':memory:')) {
        fs.mkdirSync(path.dirname(filePart), { recursive: true });
      }
    }
    return envUrl;
  }

  const dbDir = path.join(process.cwd(), 'db');
  fs.mkdirSync(dbDir, { recursive: true });
  return `file:${path.join(dbDir, 'flowsheet.db').replace(/\\/g, '/')}`;
}

const resolvedUrl = resolveDatabaseUrl();

const globalForPrisma = globalThis as unknown as {
  __fsPrisma?: PrismaClient;
  __fsDbReady?: Promise<void>;
};

export const db =
  globalForPrisma.__fsPrisma ??
  new PrismaClient({
    datasources: { db: { url: resolvedUrl } },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__fsPrisma = db;
}

export async function ensureDbReady(): Promise<void> {
  if (!globalForPrisma.__fsDbReady) {
    globalForPrisma.__fsDbReady = (async () => {
      if (resolvedUrl.startsWith('file:')) {
        await db.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
        await db.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
        await db.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
      }
    })().catch((err) => {
      globalForPrisma.__fsDbReady = undefined;
      throw err;
    });
  }
  await globalForPrisma.__fsDbReady;
}

export async function checkDbHealth(): Promise<'ok' | 'degraded'> {
  try {
    await ensureDbReady();
    await db.$queryRaw`SELECT 1`;
    return 'ok';
  } catch {
    return 'degraded';
  }
}
