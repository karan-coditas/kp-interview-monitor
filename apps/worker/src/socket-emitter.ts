import type { Redis } from 'ioredis';
import { REDIS_SOCKET_CHANNEL, socketRoom } from '@ivms/shared';
import type { SocketEvent } from '@ivms/shared';

/**
 * Publishes a socket.io event to the API gateway's Redis subscription channel.
 * The gateway (events.gateway.ts) subscribes to REDIS_SOCKET_CHANNEL and
 * forwards { room, event, data } to the appropriate socket.io room.
 */
export function createSocketEmitter(redis: Redis) {
  return {
    async toRoom(room: string, event: SocketEvent, data: unknown): Promise<void> {
      await redis.publish(REDIS_SOCKET_CHANNEL, JSON.stringify({ room, event, data }));
    },
    async toSecurity(locationId: string, event: SocketEvent, data: unknown): Promise<void> {
      await redis.publish(
        REDIS_SOCKET_CHANNEL,
        JSON.stringify({ room: socketRoom.locationSecurity(locationId), event, data }),
      );
    },
    async toUser(userId: string, event: SocketEvent, data: unknown): Promise<void> {
      await redis.publish(
        REDIS_SOCKET_CHANNEL,
        JSON.stringify({ room: socketRoom.user(userId), event, data }),
      );
    },
    async toAdmin(event: SocketEvent, data: unknown): Promise<void> {
      await redis.publish(
        REDIS_SOCKET_CHANNEL,
        JSON.stringify({ room: socketRoom.admin(), event, data }),
      );
    },
  };
}

export type SocketEmitter = ReturnType<typeof createSocketEmitter>;
