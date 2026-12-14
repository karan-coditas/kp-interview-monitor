import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { EventsGateway } from './events.gateway';
import { EventsService } from './events.service';

@Module({
  imports: [JwtModule.register({}), PrismaModule],
  providers: [EventsGateway, EventsService],
  exports: [EventsService],
})
export class GatewayModule {}
