import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let client: Redis | null = null;
let hasLoggedError = false;

/**
 * Lazily creates a Redis client. Redis is treated as a best-effort cache:
 * connection or command failures never throw to callers.
 */
export function getRedis(): Redis | null {
  if (client) return client;
  try {
    client = new Redis(env.redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => {
        if (times > 2) return null; // Stop retrying quickly if offline
        return 500;
      },
    });
    client.on('error', (err) => {
      if (!hasLoggedError) {
        logger.warn('Redis unavailable (operating with in-memory fallback)', { error: err.message });
        hasLoggedError = true;
      }
    });
    client.on('connect', () => {
      logger.info('Redis connected');
      hasLoggedError = false;
    });
    return client;
  } catch (err) {
    if (!hasLoggedError) {
      logger.warn('Redis init failed', { error: (err as Error).message });
      hasLoggedError = true;
    }
    return null;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (client) {
    await client.quit().catch(() => undefined);
    client = null;
  }
}
