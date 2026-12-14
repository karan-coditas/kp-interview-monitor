import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GatewayModule } from '../gateway/gateway.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminRoomsController } from './admin-rooms.controller';
import { AdminTemplatesController } from './admin-templates.controller';
import { AdminLocationsController } from './admin-locations.controller';
import { AdminAuditController } from './admin-audit.controller';
import { AdminMetricsController } from './admin-metrics.controller';

@Module({
  imports: [PrismaModule, AuthModule, GatewayModule],
  controllers: [
    AdminUsersController,
    AdminRoomsController,
    AdminTemplatesController,
    AdminLocationsController,
    AdminAuditController,
    AdminMetricsController,
  ],
})
export class AdminModule {}
