import { FastifyInstance } from 'fastify';
import { dbClient } from '../core/database/db.client.js';
import { s3Storage } from '../core/storage/s3.client.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { emailBloomFilter } from '../modules/auth/email-bloom.filter.js';
import { catalogFilterService } from '../modules/catalog/catalog-filter.service.js';

export async function bootstrapDatabase(app: FastifyInstance): Promise<void> {
  await dbClient.connect();

  emailBloomFilter.setHydrator(() => authRepository.listAllEmails());
  await emailBloomFilter.ensureHydrated(true);

  if (dbClient.getStatus()) {
    await catalogFilterService.ensureHydrated(true).catch((err) => {
      console.warn('[CatalogFilter] Startup hydration warning:', err?.message || err);
    });
  }

  await s3Storage.ensureMediaBucketReady().catch((err) => {
    console.warn('[Storage] Bucket init warning (S3 offline or unreachable):', err?.message || err);
  });

  // Register clean shutdown hook
  app.addHook('onClose', async () => {
    await dbClient.disconnect();
  });
}
