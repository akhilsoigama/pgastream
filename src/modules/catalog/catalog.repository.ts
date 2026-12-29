import crypto from 'node:crypto';
import { ClientSession, Collection, Filter, MongoServerError, UpdateFilter, WithId } from 'mongodb';
import { dbClient } from '../../core/database/db.client.js';
import { ConflictError, ServiceUnavailableError } from '../../shared/errors/appError.js';
import type {
  CatalogEventPayload,
  ContentRecord,
  OutboxEventRecord,
  OutboxEventType,
  OutboxTopic,
} from './catalog.types.js';

export interface OutboxSpec {
  topic: OutboxTopic;
  eventType: OutboxEventType;
}

export interface MutateWithOutboxResult {
  matched: boolean;
  doc: ContentRecord | null;
}

function stripMongoId<T extends object>(doc: WithId<T> | null): T | null {
  if (!doc) return null;
  const { _id: _ignored, ...clean } = doc;
  return clean as T;
}

function stripPublicSecrets(doc: ContentRecord | null): ContentRecord | null {
  if (!doc) return null;
  const { streamKey: _hidden, ...publicDoc } = doc;
  return publicDoc;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isContentPlayable(doc: ContentRecord): boolean {
  if (doc.status === 'DELETED') return false;
  if (doc.type === 'live') return doc.isLive && doc.liveState === 'LIVE';
  if (doc.type === 'movie') return doc.status === 'READY';
  return false;
}

export function buildCatalogEventPayload(
  doc: ContentRecord,
  eventId: string,
  eventType: OutboxEventType,
  occurredAt: Date
): CatalogEventPayload {
  return {
    eventId,
    eventType,
    contentId: doc.id,
    type: doc.type,
    status: doc.status,
    isLive: doc.isLive,
    liveState: doc.liveState,
    liveSession: doc.liveSession,
    uploadVersion: doc.uploadVersion,
    transcodeAttempt: doc.transcodeAttempt,
    catalogVersion: doc.catalogVersion,
    hlsManifestKey: doc.hlsManifestKey,
    liveManifestKey: doc.liveManifestKey,
    title: doc.title,
    plan: doc.plan,
    rail: doc.rail,
    poster: doc.poster,
    tag: doc.tag,
    top10: doc.top10,
    occurredAt: occurredAt.toISOString(),
  };
}

class CatalogRepository {
  private async requireContents(): Promise<Collection<ContentRecord>> {
    const col = await dbClient.getContentsCollection();
    if (!col) {
      throw new ServiceUnavailableError('MongoDB unavailable for catalog operations');
    }
    return col;
  }

  private async requireOutbox(): Promise<Collection<OutboxEventRecord>> {
    const col = await dbClient.getOutboxCollection();
    if (!col) {
      throw new ServiceUnavailableError('MongoDB unavailable for outbox operations');
    }
    return col;
  }

  public async create(record: ContentRecord): Promise<ContentRecord> {
    const contents = await this.requireContents();
    try {
      await contents.insertOne({ ...record });
      return record;
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictError(`Content with id "${record.id}" already exists`);
      }
      throw err;
    }
  }

  public async findById(id: string): Promise<ContentRecord | null> {
    const contents = await this.requireContents();
    return stripMongoId(await contents.findOne({ id }));
  }

  public async findByStreamKey(streamKey: string): Promise<ContentRecord | null> {
    const contents = await this.requireContents();
    return stripMongoId(
      await contents.findOne({
        streamKey,
        type: 'live',
        status: { $ne: 'DELETED' },
      })
    );
  }

  public async listForAdmin(): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const docs = await contents
      .find({ status: { $ne: 'DELETED' } })
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map((d) => stripMongoId(d)!).filter(Boolean);
  }

  public async listPublicPlayable(): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const docs = await contents
      .find(
        {
          status: { $ne: 'DELETED' },
          $or: [
            { type: 'movie', status: 'READY' },
            { type: 'live', isLive: true, liveState: 'LIVE' },
          ],
        },
        { projection: { streamKey: 0 } }
      )
      .sort({ updatedAt: -1 })
      .toArray();
    return docs.map((d) => stripPublicSecrets(stripMongoId(d))!).filter(Boolean);
  }

  public async searchPublicFallback(query: string): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const trimmed = query.trim();
    const filter: Filter<ContentRecord> = {
      status: { $ne: 'DELETED' },
      $or: [
        { type: 'movie', status: 'READY' },
        { type: 'live', isLive: true, liveState: 'LIVE' },
      ],
      ...(trimmed ? { title: { $regex: escapeRegex(trimmed), $options: 'i' } } : {}),
    };
    const docs = await contents
      .find(filter, { projection: { streamKey: 0 } })
      .sort({ updatedAt: -1 })
      .limit(50)
      .toArray();
    return docs.map((d) => stripPublicSecrets(stripMongoId(d))!).filter(Boolean);
  }

  public async listActiveLiveStreams(): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const docs = await contents
      .find({
        type: 'live',
        status: { $ne: 'DELETED' },
        isLive: true,
        liveState: { $in: ['STARTING', 'LIVE'] },
      })
      .toArray();
    return docs.map((d) => stripMongoId(d)!).filter(Boolean);
  }

  public async listStartingLiveStreams(): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const docs = await contents
      .find({
        type: 'live',
        status: { $ne: 'DELETED' },
        isLive: true,
        liveState: 'STARTING',
      })
      .toArray();
    return docs.map((d) => stripMongoId(d)!).filter(Boolean);
  }

  public async listAllNonDeletedForCleanup(): Promise<ContentRecord[]> {
    const contents = await this.requireContents();
    const docs = await contents.find({}).toArray();
    return docs.map((d) => stripMongoId(d)!).filter(Boolean);
  }

  /**
   * Direct conditional update without Outbox (used for internal upload init/abort & worker lease claims).
   */
  public async conditionalUpdate(
    filter: Filter<ContentRecord>,
    update: UpdateFilter<ContentRecord>
  ): Promise<ContentRecord | null> {
    const contents = await this.requireContents();
    const now = new Date();
    const mergedUpdate: UpdateFilter<ContentRecord> = {
      ...update,
      $set: {
        ...update.$set,
        updatedAt: now,
      },
    };
    const updated = await contents.findOneAndUpdate(filter, mergedUpdate, {
      returnDocument: 'after',
    });
    return stripMongoId(updated);
  }

  /**
   * Single-source Transactional Outbox helper (runs inside an existing Mongo session).
   * Null-guard: if filter does not match, catalogVersion does NOT increment and NO outbox event is inserted.
   */
  public async mutateWithOutboxInSession(
    session: ClientSession,
    filter: Filter<ContentRecord>,
    update: UpdateFilter<ContentRecord>,
    spec: OutboxSpec
  ): Promise<MutateWithOutboxResult> {
    const contents = await this.requireContents();
    const outbox = await this.requireOutbox();
    const now = new Date();

    const mergedUpdate: UpdateFilter<ContentRecord> = {
      ...update,
      $set: {
        ...update.$set,
        updatedAt: now,
      },
      $inc: {
        ...update.$inc,
        catalogVersion: 1,
      },
    };

    const updatedRaw = await contents.findOneAndUpdate(filter, mergedUpdate, {
      session,
      returnDocument: 'after',
    });
    const doc = stripMongoId(updatedRaw);
    if (!doc) {
      return { matched: false, doc: null };
    }

    const eventId = crypto.randomUUID();
    const payload = buildCatalogEventPayload(doc, eventId, spec.eventType, now);
    const outboxRecord: OutboxEventRecord = {
      eventId,
      topic: spec.topic,
      partitionKey: doc.id,
      eventType: spec.eventType,
      catalogVersion: doc.catalogVersion,
      payload,
      status: 'PENDING',
      attempts: 0,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      sentAt: null,
    };

    await outbox.insertOne(outboxRecord, { session });
    return { matched: true, doc };
  }

  public async mutateWithOutbox(
    filter: Filter<ContentRecord>,
    update: UpdateFilter<ContentRecord>,
    spec: OutboxSpec
  ): Promise<MutateWithOutboxResult> {
    return dbClient.withTransaction((session) =>
      this.mutateWithOutboxInSession(session, filter, update, spec)
    );
  }
}

export const catalogRepository = new CatalogRepository();
