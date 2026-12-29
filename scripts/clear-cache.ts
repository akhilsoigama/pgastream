import { redisClient } from '../src/core/redis/redis.client.js';

async function main() {
  try {
    if (redisClient.status !== 'ready') {
      await redisClient.connect();
    }
    const keys = await redisClient.keys('pgastream:*');
    if (keys.length > 0) {
      await redisClient.del(...keys);
    }
    await redisClient.quit();
    process.exit(0);
  } catch (err: any) {
    console.warn('ℹ️ Redis server not reachable or offline in local dev:', err.message);
    process.exit(0);
  }
}

main();
