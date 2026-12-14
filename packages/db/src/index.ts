import { PrismaClient } from '@prisma/client';

export * from '@prisma/client';

export interface CreatePrismaClientOptions {
  /** Defaults to the DATABASE_URL environment variable. */
  databaseUrl?: string;
  log?: ('query' | 'info' | 'warn' | 'error')[];
}

/** One client per process; Prisma pools connections internally. */
export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  return new PrismaClient({
    datasourceUrl: options.databaseUrl,
    log: options.log ?? ['warn', 'error'],
  });
}

/** Lightweight connectivity probe used by readiness checks. */
export async function pingDatabase(client: PrismaClient): Promise<boolean> {
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
