import { FastifyInstance } from 'fastify';
import { redisClient } from '../core/redis/redis.client.js';

export async function bootstrapRedis(app: FastifyInstance): Promise<void> {
  try {
    await redisClient.connect();
  } catch (err: any) {
    console.warn('[Redis] Starting with offline/graceful degradation (No active Redis server):', err.message);
  }

  app.addHook('onClose', async () => {
    if (redisClient.status === 'ready') {
      await redisClient.quit();
    }
  });
}
