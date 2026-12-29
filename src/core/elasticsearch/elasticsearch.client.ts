import { Client } from '@elastic/elasticsearch';
import { config } from '../../config/env.js';

class ElasticsearchClientSingleton {
  private static instance: Client | null = null;

  public static getInstance(): Client {
    if (!ElasticsearchClientSingleton.instance) {
      ElasticsearchClientSingleton.instance = new Client({
        node: config.elasticsearch.node,
        maxRetries: 2,
        requestTimeout: 2000,
      });
    }
    return ElasticsearchClientSingleton.instance;
  }
}

export const esClient = ElasticsearchClientSingleton.getInstance();
