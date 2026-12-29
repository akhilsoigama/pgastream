import type { Consumer } from 'kafkajs';
import { config } from '../config/env.js';
import { esClient } from '../core/elasticsearch/elasticsearch.client.js';
import { kafkaClient } from '../core/kafka/kafka.client.js';
import { catalogFilterService } from '../modules/catalog/catalog-filter.service.js';
import type { CatalogEventPayload } from '../modules/catalog/catalog.types.js';

const SYNC_BACKOFF_MS = [500, 1500, 3000]; // Best-effort 3 attempts per worker run

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureContentsEsIndex(): Promise<void> {
  if (!config.elasticsearch.enabled) return;
  try {
    const exists = await esClient.indices.exists({ index: 'contents' });
    if (!exists) {
      await esClient.indices.create({
        index: 'contents',
        body: {
          mappings: {
            properties: {
              title: { type: 'text' },
              type: { type: 'keyword' },
              status: { type: 'keyword' },
              plan: { type: 'keyword' },
              rail: { type: 'keyword' },
              liveState: { type: 'keyword' },
              isLive: { type: 'boolean' },
              top10: { type: 'boolean' },
              catalogVersion: { type: 'long' },
            },
          },
        },
      });
    }
  } catch (err: any) {
    console.warn('[SyncWorker] ES index ensure warning:', err?.message || err);
  }
}

async function syncElasticsearch(event: CatalogEventPayload): Promise<void> {
  if (!config.elasticsearch.enabled) return;

  try {
    // Always index (including status: 'DELETED' soft-delete doc) with external catalogVersion.
    // Avoids ES gc_deletes (60s) letting a stale v5 READY resurrect a deleted v6 movie.
    await esClient.index({
      index: 'contents',
      id: event.contentId,
      version: event.catalogVersion,
      version_type: 'external',
      document: {
        contentId: event.contentId,
        title: event.title,
        type: event.type,
        status: event.status,
        plan: event.plan,
        rail: event.rail,
        poster: event.poster,
        tag: event.tag,
        top10: event.top10,
        isLive: event.isLive,
        liveState: event.liveState,
        liveSession: event.liveSession,
        catalogVersion: event.catalogVersion,
        updatedAt: event.occurredAt,
      },
    });
  } catch (err: any) {
    const statusCode = err?.meta?.statusCode;
    if (statusCode === 409) {
      // Idempotent skip: ES already has an equal or newer catalogVersion
      return;
    }
    throw err;
  }
}

async function syncRedis(event: CatalogEventPayload): Promise<void> {
  const result = await catalogFilterService.syncEvent(event);
  if (result === 'OFFLINE') {
    throw new Error('Redis offline while syncing catalog event');
  }
}

class SyncWorker {
  private consumer: Consumer | null = null;

  public async start(): Promise<void> {
    if (this.consumer) return;
    await kafkaClient.ensureKafkaTopics();

    const consumer = kafkaClient.createConsumer('catalog-sync-workers');
    await consumer.connect();
    await consumer.subscribe({
      topics: ['catalog.video.ready', 'catalog.content.updated'],
      fromBeginning: false,
    });

    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message }) => {
        const nextOffset = String(Number(message.offset) + 1);
        const raw = message.value?.toString('utf-8');
        if (!raw) {
          await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
          return;
        }

        let event: CatalogEventPayload;
        try {
          event = JSON.parse(raw) as CatalogEventPayload;
        } catch (err: any) {
          await kafkaClient.publishEvent('catalog.dlq', message.key?.toString() || 'unknown', {
            originalTopic: topic,
            partition,
            offset: message.offset,
            errorMessage: err?.message || 'Malformed JSON',
            failedAt: new Date().toISOString(),
            attempts: 1,
            rawValue: raw,
          });
          await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
          return;
        }

        let lastError: unknown = null;
        let succeeded = false;

        for (let attempt = 0; attempt < SYNC_BACKOFF_MS.length; attempt++) {
          try {
            // Independent sinks: neither gates the other; both must pass before Kafka commit
            await Promise.all([syncRedis(event), syncElasticsearch(event)]);
            succeeded = true;
            break;
          } catch (err) {
            lastError = err;
            if (attempt < SYNC_BACKOFF_MS.length - 1) {
              await sleep(SYNC_BACKOFF_MS[attempt]);
            }
          }
        }

        if (!succeeded) {
          const errorMessage =
            lastError instanceof Error ? lastError.message : String(lastError);
          // Only commit offset after DLQ publish succeeds (if Kafka is down, throw so no data is lost)
          await kafkaClient.publishEvent('catalog.dlq', event.contentId, {
            originalTopic: topic,
            partition,
            offset: message.offset,
            errorMessage,
            failedAt: new Date().toISOString(),
            attempts: SYNC_BACKOFF_MS.length,
            payload: event,
          });
          console.error(
            `[SyncWorker] Sent poison event to catalog.dlq (contentId=${event.contentId}, v=${event.catalogVersion}): ${errorMessage}`
          );
        }

        await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
      },
    });

    this.consumer = consumer;
    console.log('[SyncWorker] Started (autoCommit=false, DLQ=catalog.dlq)');
  }

  public async stop(): Promise<void> {
    if (this.consumer) {
      await this.consumer.disconnect().catch(() => undefined);
      this.consumer = null;
    }
    console.log('[SyncWorker] Stopped');
  }
}

export const syncWorker = new SyncWorker();
