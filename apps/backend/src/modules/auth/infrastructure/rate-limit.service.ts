import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from '../../../infrastructure/redis/redis.service';

interface LocalCounter {
    count: number;
    expiresAt: number;
}

@Injectable()
export class RateLimitService {
    private readonly fallbackStore = new Map<string, LocalCounter>();

    constructor(private readonly redis: RedisService) {}

    async consumeOrThrow(bucketKey: string, limit: number, windowSeconds: number): Promise<void> {
        const redisKey = `rl:${bucketKey}`;
        const count = await this.redis.incrementWithTtl(redisKey, windowSeconds);

        if (count !== null) {
            if (count > limit) {
                throw new HttpException(
                    'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.',
                    HttpStatus.TOO_MANY_REQUESTS,
                );
            }
            return;
        }

        // Fallback in-memory counter if Redis is temporarily unavailable
        const now = Date.now();
        const existing = this.fallbackStore.get(redisKey);
        if (!existing || existing.expiresAt <= now) {
            this.fallbackStore.set(redisKey, { count: 1, expiresAt: now + windowSeconds * 1000 });
            return;
        }
        existing.count += 1;
        if (existing.count > limit) {
            throw new HttpException(
                'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }
    }
}
