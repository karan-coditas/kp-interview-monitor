import { Injectable, Logger } from '@nestjs/common';
import { type SocketEvent, socketRoom } from '@ivms/shared';
import type { Server } from 'socket.io';

/**
 * Thin façade over the Socket.IO server.
 * Other NestJS services emit events through this instead of importing
 * EventsGateway directly (avoids circular deps and keeps the gateway pure I/O).
 */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private server: Server | null = null;

  /** Called by EventsGateway.afterInit to wire in the server reference. */
  setServer(server: Server): void {
    this.server = server;
  }

  emit(room: string, event: SocketEvent, data: unknown): void {
    if (!this.server) {
      this.logger.warn({ room, event }, 'EventsService.emit called before server ready');
      return;
    }
    this.server.to(room).emit(event, data);
  }

  emitToUser(userId: string, event: SocketEvent, data: unknown): void {
    this.emit(socketRoom.user(userId), event, data);
  }

  emitToSecurity(locationId: string, event: SocketEvent, data: unknown): void {
    this.emit(socketRoom.locationSecurity(locationId), event, data);
  }

  emitToTa(locationId: string, event: SocketEvent, data: unknown): void {
    this.emit(socketRoom.locationTa(locationId), event, data);
  }

  emitToAdmin(event: SocketEvent, data: unknown): void {
    this.emit(socketRoom.admin(), event, data);
  }
}
