import { FastifyInstance } from 'fastify';
import { bootstrapLogger } from './logger.bootstrap.js';
import { bootstrapHelmet } from './helmet.bootstrap.js';
import { bootstrapCors } from './cors.bootstrap.js';
import { bootstrapSwagger } from './swagger.bootstrap.js';
import { bootstrapJwt } from './jwt.bootstrap.js';
import { bootstrapDatabase } from './database.bootstrap.js';
import { bootstrapElasticsearch } from './elasticsearch.bootstrap.js';
import { bootstrapRedis } from './redis.bootstrap.js';
import { bootstrapTelemetry } from './telemetry.bootstrap.js';
import { config } from '../config/env.js';

/**
 * Bootstrap Orchestrator
 * Executes all subsystem lifecycles in deterministic order
 */
export async function runBootstrap(app: FastifyInstance): Promise<void> {
  // 1. Observability & Logging
  await bootstrapLogger(app);
  await bootstrapTelemetry(app);

  // 2. Security (Helmet, CORS)
  await bootstrapHelmet(app);
  await bootstrapCors(app);

  // 3. API Documentation & Auth Plugins
  await bootstrapSwagger(app);
  await bootstrapJwt(app);

  // 4. Infrastructure (Connect Redis before DB so DB startup hydrates Redis Bloom Filter)
  await bootstrapRedis(app);
  await bootstrapDatabase(app);
  if (config.elasticsearch.enabled) {
    await bootstrapElasticsearch(app);
  }
}
