/**
 * Local / dev seed data (BRD §10, DEP-01): one location, 5 cabins, a user per
 * role and the default feedback template. Seeds are added alongside the
 * stories that introduce those tables; until then this only checks the
 * connection so the seed step in the pipeline is wired end to end.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
  console.log('Seed: database reachable, no seed data defined yet.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
