import { Inject, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, Socket } from 'socket.io';
import { REDIS_SOCKET_CHANNEL, socketRoom } from '@ivms/shared';
import type { SocketEvent } from '@ivms/shared';
import { ENV, type Env } from '../config/env';
import { REDIS_CLIENT } from '../redis/redis.module';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from './events.service';

interface WorkerSocketPayload {
  room: string;
  event: SocketEvent;
  data: unknown;
}

@WebSocketGateway({
  cors: { origin: '*', credentials: false },
  transports: ['websocket', 'polling'],
})
export class EventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer() server!: Server;

  private readonly logger = new Logger(EventsGateway.name);
  private readonly pubClient: Redis;
  private readonly subClient: Redis;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {
    // Create dedicated pub/sub Redis clients immediately so they are ready before
    // afterInit fires (afterInit runs before onModuleInit in NestJS lifecycle).
    this.pubClient = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.subClient = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
  }

  onModuleInit(): void {
    // clients already created in constructor
  }

  async onModuleDestroy(): Promise<void> {
    await this.subClient.unsubscribe(REDIS_SOCKET_CHANNEL);
    this.pubClient.disconnect();
    this.subClient.disconnect();
  }

  afterInit(server: Server): void {
    // Wire Redis adapter so events broadcast across multiple API replicas.
    server.adapter(createAdapter(this.pubClient, this.subClient));

    // Forward events published by the worker via Redis pub/sub to socket.io rooms.
    void this.subClient.subscribe(REDIS_SOCKET_CHANNEL);
    this.subClient.on('message', (_channel: string, raw: string) => {
      try {
        const payload = JSON.parse(raw) as WorkerSocketPayload;
        server.to(payload.room).emit(payload.event, payload.data);
      } catch {
        this.logger.warn({ raw }, 'Failed to parse Redis socket payload');
      }
    });

    this.eventsService.setServer(server);
    this.logger.log('Socket.IO gateway initialised');
  }

  async handleConnection(client: Socket): Promise<void> {
    const token =
      (client.handshake.auth as Record<string, string | undefined>).token ??
      (client.handshake.query.token as string | undefined);

    if (!token) {
      client.emit('error', 'Missing access token');
      client.disconnect(true);
      return;
    }

    let payload: { sub: string };
    try {
      payload = this.jwt.verify<{ sub: string }>(token, { secret: this.env.JWT_SECRET });
    } catch {
      client.emit('error', 'Invalid or expired token');
      client.disconnect(true);
      return;
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.active) {
      client.emit('error', 'User not found or inactive');
      client.disconnect(true);
      return;
    }

    // Assign rooms based on role and location (US-09-01).
    const rooms: string[] = [socketRoom.user(user.id)];

    if (user.locationId) {
      if (user.role === 'SECURITY') rooms.push(socketRoom.locationSecurity(user.locationId));
      if (user.role === 'TA') rooms.push(socketRoom.locationTa(user.locationId));
    }
    if (user.role === 'ADMIN') rooms.push(socketRoom.admin());

    for (const room of rooms) await client.join(room);

    this.logger.debug({ userId: user.id, role: user.role, rooms }, 'client connected');
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug({ id: client.id }, 'client disconnected');
  }
}
