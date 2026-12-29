import fastify, { FastifyInstance } from 'fastify';
import { runBootstrap } from './bootstrap/index.js';
import { adminAuthRoutes } from './modules/admin/admin-auth.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import {
  adminCatalogRoutes,
  internalIngestRoutes,
  publicCatalogRoutes,
} from './modules/catalog/catalog.routes.js';
import { AppError } from './shared/errors/appError.js';
import { errorResponse } from './shared/utils/response.util.js';

/**
 * Fastify Application Factory
 * Pure assembly: runs bootstrap pipeline, mounts domain modules, sets global error handler
 */
export async function buildApp(): Promise<FastifyInstance> {
  const app = fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
      transport:
        process.env.NODE_ENV !== 'production'
          ? {
              target: 'pino-pretty',
              options: {
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname',
              },
            }
          : undefined,
    },
    disableRequestLogging: true, // Controlled in logger.bootstrap.ts
  });

  // 1. Run Subsystem Initializers (Helmet, Cors, DB, Redis, Telemetry)
  await runBootstrap(app);

  // 2. Global Domain Error Handling
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(errorResponse(error.message));
    }

    request.log.error(error);
    return reply.status(500).send(errorResponse('Internal Server Error'));
  });

  // 3. Register Domain Modules (PgaStream Vertical Slices)
  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(adminAuthRoutes, { prefix: '/api/v1/admin/auth' });
  await app.register(adminCatalogRoutes, { prefix: '/api/v1/admin/catalog' });
  await app.register(publicCatalogRoutes, { prefix: '/api/v1/catalog' });
  await app.register(internalIngestRoutes, { prefix: '/api/v1/internal' });

  return app;
}
