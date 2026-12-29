import { FastifyInstance } from 'fastify';
import { esClient } from '../core/elasticsearch/elasticsearch.client.js';

export async function bootstrapElasticsearch(app: FastifyInstance): Promise<void> {
  try {
    const health = await esClient.cluster.health();
  } catch (err: any) {
    console.warn('[Elasticsearch] Starting with offline/graceful degradation (No active ES server):', err.message);
  }

  app.addHook('onClose', async () => {
    await esClient.close();
  });
}