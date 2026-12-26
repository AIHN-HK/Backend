import { createHash, randomUUID } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import Redis from 'ioredis';
import type { TokenPayload } from 'src/core/types/token.payload';

export const MAX_ACCESS_TTL_SECONDS = 3600;

@Injectable()
export class AuthAccessService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async assertActive(payload: TokenPayload) {
    const issued = payload.sessionStartedAtMs ?? (payload.iat ?? NaN) * 1000;
    if (!Number.isSafeInteger(issued) || issued <= 0) {
      throw new UnauthorizedException();
    }
    const marker = await this.redis
      .get(`auth:revoked-before:${payload.userId}`)
      .catch(() => {
        throw new ServiceUnavailableException(
          'Session verification unavailable',
        );
      });
    if (
      marker !== null &&
      (!Number.isSafeInteger(Number(marker)) || issued <= Number(marker))
    ) {
      throw new UnauthorizedException();
    }
  }

  async revoke(userId: number): Promise<number> {
    const now = Date.now();
    // Keep the newest cutoff when revocations finish out of order across instances.
    return Number(
      await this.redis
        .eval(
          `
      local cutoff = math.max(tonumber(redis.call('GET', KEYS[1])) or 0, tonumber(ARGV[1]))
      redis.call('SET', KEYS[1], string.format('%.0f', cutoff), 'EX', ARGV[2])
      return cutoff
    `,
          1,
          `auth:revoked-before:${userId}`,
          now,
          MAX_ACCESS_TTL_SECONDS + 1,
        )
        .catch(() => {
          throw new ServiceUnavailableException(
            'Session revocation unavailable',
          );
        }),
    );
  }

  async reserveLogin(email: string): Promise<() => Promise<unknown>> {
    const key = `auth:login:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex')}`;
    // ponytail: fixed 15-minute window from the first attempt; no sliding lockout.
    const window = await this.redis
      .eval(
        `
      local count = tonumber(redis.call('HGET', KEYS[1], 'count') or '0')
      if count >= 10 then return false end
      if count == 0 and redis.call('EXISTS', KEYS[1]) == 0 then
        redis.call('HSET', KEYS[1], 'window', ARGV[1])
        redis.call('EXPIRE', KEYS[1], 900)
      end
      redis.call('HINCRBY', KEYS[1], 'count', 1)
      return redis.call('HGET', KEYS[1], 'window')
    `,
        1,
        key,
        randomUUID(),
      )
      .catch(() => {
        throw new ServiceUnavailableException('Login protection unavailable');
      });
    if (typeof window !== 'string') {
      throw new HttpException(
        'Bạn đã thử quá nhiều lần. Hãy thử lại sau.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // Refund only this successful attempt and only in the original window.
    return () =>
      this.redis
        .eval(
          `
      if redis.call('HGET', KEYS[1], 'window') == ARGV[1] then
        return redis.call('HINCRBY', KEYS[1], 'count', -1)
      end
    `,
          1,
          key,
          window,
        )
        .catch(() => undefined);
  }
}
