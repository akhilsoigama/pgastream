import crypto from 'node:crypto';
import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/appError.js';
import { successResponse } from '../../shared/utils/response.util.js';
import {
  catalogService,
  type CreateCatalogInput,
  type IngestAuthInput,
  type InitUploadInput,
  type PosterUploadUrlInput,
} from './catalog.service.js';

function verifyInternalIngestSecret(provided?: string): boolean {
  const expected = config.streaming.internalIngestSecret;
  if (!provided || !expected) return false;

  // Hash both to fixed 32-byte SHA-256 digests so timingSafeEqual never throws RangeError
  // on mismatched lengths and does not leak secret length via early return.
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

class CatalogController {
  public async adminList(_request: FastifyRequest, reply: FastifyReply) {
    const items = await catalogService.listForAdmin();
    return reply.send(successResponse(items));
  }

  public async adminCreate(
    request: FastifyRequest<{ Body: CreateCatalogInput }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.createItem(request.body);
    return reply.status(201).send(successResponse(item, 'Catalog item created'));
  }

  public async adminGetPosterUploadUrl(
    request: FastifyRequest<{ Body: PosterUploadUrlInput }>,
    reply: FastifyReply
  ) {
    const data = await catalogService.createPosterUploadUrl(request.body);
    return reply.status(201).send(successResponse(data, 'Poster upload URL created'));
  }

  public async adminInitUpload(
    request: FastifyRequest<{ Params: { id: string }; Body: InitUploadInput }>,
    reply: FastifyReply
  ) {
    const data = await catalogService.initMultipartUpload(request.params.id, request.body);
    return reply.status(201).send(successResponse(data, 'Multipart upload initialized'));
  }

  public async adminGetPartUrl(
    request: FastifyRequest<{ Params: { id: string }; Body: { partNumber: number } }>,
    reply: FastifyReply
  ) {
    const data = await catalogService.getUploadPartUrl(request.params.id, request.body.partNumber);
    return reply.send(successResponse(data));
  }

  public async adminCompleteUpload(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.completeMultipartUpload(request.params.id);
    return reply.status(202).send(successResponse(item, 'Upload verified and queued for processing'));
  }

  public async adminAbortUpload(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.abortMultipartUpload(request.params.id);
    return reply.send(successResponse(item, 'Upload aborted'));
  }

  public async adminGetProgress(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const data = await catalogService.getProgress(request.params.id);
    return reply.send(successResponse(data));
  }

  public async adminRetry(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.retryTranscode(request.params.id);
    return reply.status(202).send(successResponse(item, 'Transcode retry queued'));
  }

  public async adminToggleLive(
    request: FastifyRequest<{ Params: { id: string }; Body: { isLive: boolean } }>,
    reply: FastifyReply
  ) {
    const result = await catalogService.toggleLive(request.params.id, request.body.isLive);
    const msg = result.alreadyInState
      ? 'Stream already in requested state'
      : request.body.isLive
      ? 'Live session starting'
      : 'Live stream stopped';
    return reply.send(successResponse(result.item, msg));
  }

  public async adminRotateStreamKey(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.rotateStreamKey(request.params.id);
    return reply.send(successResponse(item, 'Stream key updated'));
  }

  public async adminDelete(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const item = await catalogService.softDelete(request.params.id);
    return reply.send(successResponse(item, 'Catalog item deleted'));
  }

  public async publicList(_request: FastifyRequest, reply: FastifyReply) {
    const items = await catalogService.listPublicCatalog();
    return reply.send(successResponse(items));
  }

  public async publicSearch(
    request: FastifyRequest<{ Querystring: { q?: string } }>,
    reply: FastifyReply
  ) {
    const items = await catalogService.searchPublicCatalog(request.query.q ?? '');
    return reply.send(successResponse(items));
  }

  public async play(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    if (!request.authUser) {
      throw new UnauthorizedError();
    }
    const data = await catalogService.getPlaybackAccess(request.params.id, request.authUser.userId);
    return reply.send(successResponse(data));
  }

  public async internalIngestReady(
    request: FastifyRequest<{ Body: { contentId: string; liveSession: number } }>,
    reply: FastifyReply
  ) {
    const headerSecret = request.headers['x-internal-ingest-secret'];
    const provided = Array.isArray(headerSecret) ? headerSecret[0] : headerSecret;
    if (!verifyInternalIngestSecret(provided)) {
      throw new ForbiddenError('Invalid internal ingest secret');
    }

    const result = await catalogService.markLiveIngestReady(
      request.body.contentId,
      request.body.liveSession
    );
    return reply.send(successResponse(result));
  }

  public async internalIngestAuth(
    request: FastifyRequest<{ Body: IngestAuthInput }>,
    reply: FastifyReply
  ) {
    const result = await catalogService.verifyIngestAuth(request.body);
    if (!result.allowed) {
      throw new ForbiddenError('Stream key not authorized or channel is offline');
    }
    return reply.send({ ok: true, contentId: result.contentId });
  }
}

export const catalogController = new CatalogController();
