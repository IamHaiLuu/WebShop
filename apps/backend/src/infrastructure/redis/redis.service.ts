import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { loadAppEnv } from '../../config/env.config';

@Injectable()
export class RedisService implements OnModuleDestroy {
    private readonly logger = new Logger(RedisService.name);
    private readonly client: Redis;
    private connected = false;

    constructor() {
        const env = loadAppEnv();
        this.client = new Redis(env.REDIS_URL, {
            maxRetriesPerRequest: 2,
            enableOfflineQueue: false,
            lazyConnect: false,
            retryStrategy: (times) => Math.min(times * 250, 3000),
        });

        this.client.on('ready', () => {
            this.connected = true;
            this.logger.log('Connected to Redis');
        });

        this.client.on('error', (err) => {
            this.connected = false;
            this.logger.warn(`Redis connection warning: ${err.message}`);
        });

        this.client.on('end', () => {
            this.connected = false;
        });
    }

    getRawClient(): Redis {
        return this.client;
    }

    isReady(): boolean {
        return this.connected && this.client.status === 'ready';
    }

    async ping(): Promise<boolean> {
        try {
            const res = await this.client.ping();
            return res === 'PONG';
        } catch {
            return false;
        }
    }

    async getJson<T>(key: string): Promise<T | null> {
        if (!this.isReady()) return null;
        try {
            const raw = await this.client.get(key);
            if (!raw) return null;
            return JSON.parse(raw) as T;
        } catch (err) {
            this.logger.warn(`Cache read skipped for ${key}: ${(err as Error).message}`);
            return null;
        }
    }

    async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
        if (!this.isReady()) return;
        try {
            await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
        } catch (err) {
            this.logger.warn(`Cache write skipped for ${key}: ${(err as Error).message}`);
        }
    }

    async del(key: string): Promise<void> {
        if (!this.isReady()) return;
        try {
            await this.client.del(key);
        } catch (err) {
            this.logger.warn(`Cache delete skipped for ${key}: ${(err as Error).message}`);
        }
    }

    /**
     * Non-blocking SCAN-based cache invalidation (never uses blocking KEYS *).
     */
    async invalidateByPrefix(prefix: string): Promise<number> {
        if (!this.isReady()) return 0;
        let cursor = '0';
        let deleted = 0;
        try {
            do {
                const [nextCursor, keys] = await this.client.scan(
                    cursor,
                    'MATCH',
                    `${prefix}*`,
                    'COUNT',
                    100,
                );
                cursor = nextCursor;
                if (keys.length > 0) {
                    deleted += await this.client.del(...keys);
                }
            } while (cursor !== '0');
        } catch (err) {
            this.logger.warn(
                `Cache prefix invalidation skipped for ${prefix}: ${(err as Error).message}`,
            );
        }
        return deleted;
    }

    async incrementWithTtl(key: string, ttlSeconds: number): Promise<number | null> {
        if (!this.isReady()) return null;
        try {
            const multi = this.client.multi();
            multi.incr(key);
            multi.expire(key, ttlSeconds, 'NX');
            const results = await multi.exec();
            if (!results || !results[0] || results[0][0]) {
                return null;
            }
            return Number(results[0][1]);
        } catch {
            return null;
        }
    }

    async sadd(key: string, member: string, ttlSeconds?: number): Promise<void> {
        if (!this.isReady()) return;
        try {
            await this.client.sadd(key, member);
            if (ttlSeconds) {
                await this.client.expire(key, ttlSeconds);
            }
        } catch {
            // ignore if redis temporarily down
        }
    }

    async srem(key: string, member: string): Promise<void> {
        if (!this.isReady()) return;
        try {
            await this.client.srem(key, member);
        } catch {
            // ignore
        }
    }

    async smembers(key: string): Promise<string[]> {
        if (!this.isReady()) return [];
        try {
            return await this.client.smembers(key);
        } catch {
            return [];
        }
    }

    async onModuleDestroy(): Promise<void> {
        try {
            await this.client.quit();
        } catch {
            this.client.disconnect();
        }
    }
}
