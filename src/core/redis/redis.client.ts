import { Redis } from 'ioredis';
import { config } from '../../config/env.js';

class RedisClientSingleton {
  private static instance: Redis | null = null;

  public static getInstance(): Redis {
    if (!RedisClientSingleton.instance) {
      RedisClientSingleton.instance = new Redis({
        host: config.redis.host,
        port: config.redis.port,
        password: config.redis.password,
        lazyConnect: true,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
          if (times > 3) return null; // Avoid blocking local dev if Redis is not running
          return Math.min(times * 200, 1000);
        },
      });

      RedisClientSingleton.instance.on('error', (err) => {
        console.warn('[Redis] Connection warning (Offline/Mock fallback mode active):', err.message);
      });
    }
    return RedisClientSingleton.instance;
  }
}

export const redisClient = RedisClientSingleton.getInstance();
