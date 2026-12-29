import { dbClient } from '../core/database/db.client.js';
import { esClient } from '../core/elasticsearch/elasticsearch.client.js';
import { kafkaClient } from '../core/kafka/kafka.client.js';
import { redisClient } from '../core/redis/redis.client.js';
import { s3Storage } from '../core/storage/s3.client.js';
import { catalogFilterService } from '../modules/catalog/catalog-filter.service.js';
import { liveIngestWorker } from './live-ingest.worker.js';
import { outboxRelayWorker } from './outbox-relay.worker.js';
import { sweepersWorker } from './sweepers.worker.js';
import { ensureContentsEsIndex, syncWorker } from './sync.worker.js';
import { transcoderWorker } from './transcoder.worker.js';

async function startWorkers(): Promise<void> {
  try {
    await redisClient.connect().catch((err: any) => {
      console.warn('[Workers] Redis connect warning:', err?.message || err);
    });
    await dbClient.connect();
    await s3Storage.ensureMediaBucketReady().catch((err: any) => {
      console.warn('[Workers] S3 bucket init warning:', err?.message || err);
    });
    await kafkaClient.ensureKafkaTopics();
    await ensureContentsEsIndex();

    if (dbClient.getStatus()) {
      await catalogFilterService.ensureHydrated(true).catch((err: any) => {
        console.warn('[Workers] Catalog filter hydration warning:', err?.message || err);
      });
    }

    outboxRelayWorker.start();
    sweepersWorker.start();
    liveIngestWorker.start();
    await syncWorker.start();
    await transcoderWorker.start();

    console.log('[Workers] All PgaStream workers running');

    const shutdown = async () => {
      console.log('[Workers] Shutting down gracefully...');
      outboxRelayWorker.stop();
      sweepersWorker.stop();
      await liveIngestWorker.stop();
      await syncWorker.stop();
      await transcoderWorker.stop();
      await kafkaClient.disconnect();
      await esClient.close().catch(() => undefined);
      await dbClient.disconnect();
      if (redisClient.status === 'ready') {
        await redisClient.quit().catch(() => undefined);
      }
      process.exit(0);
    };

    process.on('SIGINT', () => {
      void shutdown();
    });
    process.on('SIGTERM', () => {
      void shutdown();
    });
  } catch (err) {
    console.error('[Workers] Fatal startup error:', err);
    process.exit(1);
  }
}

void startWorkers();
