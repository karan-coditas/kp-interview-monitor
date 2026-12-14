import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, pingDatabase } from '@ivms/db';

/** Prisma connects lazily on first query, so the API boots even if the DB is briefly down. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  isHealthy(): Promise<boolean> {
    return pingDatabase(this);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
