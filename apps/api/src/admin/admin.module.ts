import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminUsersController } from './admin-users.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AdminUsersController],
})
export class AdminModule {}
