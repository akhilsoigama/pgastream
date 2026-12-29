import { esClient } from '../src/core/elasticsearch/elasticsearch.client.js';

async function main() {
  try {
    const exists = await esClient.indices.exists({ index: 'contents' });
    if (!exists) {
      await esClient.indices.create({
        index: 'contents',
        body: {
          mappings: {
            properties: {
              title: { type: 'text' },
              genre: { type: 'keyword' },
              language: { type: 'keyword' },
            },
          },
        },
      });
    }
    await esClient.close();
    process.exit(0);
  } catch (err: any) {
    console.warn('ℹ️ Elasticsearch not reachable or offline in local dev:', err.message);
    process.exit(0);
  }
}

main();
