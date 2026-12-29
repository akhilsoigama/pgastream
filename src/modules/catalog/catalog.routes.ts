import { FastifyInstance } from 'fastify';
import { requireAdmin, requireAuth } from '../../shared/middleware/auth.guard.js';
import { catalogController } from './catalog.controller.js';
import {
  adminCatalogIdActionSchema,
  adminListCatalogSchema,
  createContentSchema,
  initUploadSchema,
  internalIngestAuthSchema,
  internalIngestReadySchema,
  partUrlSchema,
  playbackSchema,
  posterUploadUrlSchema,
  publicListCatalogSchema,
  publicSearchCatalogSchema,
  toggleLiveSchema,
} from './catalog.schema.js';
import type {
  CreateCatalogInput,
  IngestAuthInput,
  InitUploadInput,
  PosterUploadUrlInput,
} from './catalog.service.js';

export async function adminCatalogRoutes(app: FastifyInstance): Promise<void> {
  const adminGuard = [requireAuth, requireAdmin];

  app.get('/', { schema: adminListCatalogSchema, preHandler: adminGuard }, catalogController.adminList);
  app.post<{ Body: CreateCatalogInput }>(
    '/',
    { schema: createContentSchema, preHandler: adminGuard },
    catalogController.adminCreate
  );
  app.post<{ Body: PosterUploadUrlInput }>(
    '/poster/upload-url',
    { schema: posterUploadUrlSchema, preHandler: adminGuard },
    catalogController.adminGetPosterUploadUrl
  );
  app.post<{ Params: { id: string }; Body: InitUploadInput }>(
    '/:id/upload/init',
    { schema: initUploadSchema, preHandler: adminGuard },
    catalogController.adminInitUpload
  );
  app.post<{ Params: { id: string }; Body: { partNumber: number } }>(
    '/:id/upload/part-url',
    { schema: partUrlSchema, preHandler: adminGuard },
    catalogController.adminGetPartUrl
  );
  app.post<{ Params: { id: string } }>(
    '/:id/upload/complete',
    { schema: adminCatalogIdActionSchema('Verify parts, complete upload, and queue transcode'), preHandler: adminGuard },
    catalogController.adminCompleteUpload
  );
  app.post<{ Params: { id: string } }>(
    '/:id/upload/abort',
    { schema: adminCatalogIdActionSchema('Abort active multipart upload'), preHandler: adminGuard },
    catalogController.adminAbortUpload
  );
  app.get<{ Params: { id: string } }>(
    '/:id/progress',
    { schema: adminCatalogIdActionSchema('Get transcoding job progress'), preHandler: adminGuard },
    catalogController.adminGetProgress
  );
  app.post<{ Params: { id: string } }>(
    '/:id/retry',
    { schema: adminCatalogIdActionSchema('Retry a FAILED movie transcode job'), preHandler: adminGuard },
    catalogController.adminRetry
  );
  app.patch<{ Params: { id: string }; Body: { isLive: boolean } }>(
    '/:id/live',
    { schema: toggleLiveSchema, preHandler: adminGuard },
    catalogController.adminToggleLive
  );
  app.post<{ Params: { id: string } }>(
    '/:id/live/rotate-key',
    { schema: adminCatalogIdActionSchema('Generate or rotate RTMP stream key'), preHandler: adminGuard },
    catalogController.adminRotateStreamKey
  );
  app.delete<{ Params: { id: string } }>(
    '/:id',
    { schema: adminCatalogIdActionSchema('Soft delete a catalog item'), preHandler: adminGuard },
    catalogController.adminDelete
  );
}

export async function publicCatalogRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { schema: publicListCatalogSchema }, catalogController.publicList);
  app.get<{ Querystring: { q?: string } }>(
    '/search',
    { schema: publicSearchCatalogSchema },
    catalogController.publicSearch
  );
  app.get<{ Params: { id: string } }>(
    '/:id/play',
    { schema: playbackSchema, preHandler: [requireAuth] },
    catalogController.play
  );
  app.post<{ Params: { id: string } }>(
    '/:id/play/refresh',
    { schema: playbackSchema, preHandler: [requireAuth] },
    catalogController.play
  );
}

export async function internalIngestRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: { contentId: string; liveSession: number } }>(
    '/ingest/ready',
    { schema: internalIngestReadySchema },
    catalogController.internalIngestReady
  );
  app.post<{ Body: IngestAuthInput }>(
    '/ingest/auth',
    { schema: internalIngestAuthSchema },
    catalogController.internalIngestAuth
  );
}
