import { ClientSession, Collection, Db, MongoClient } from 'mongodb';
import { config } from '../../config/env.js';
import type { UserRecord } from '../../modules/auth/auth.types.js';
import type { ContentRecord, OutboxEventRecord } from '../../modules/catalog/catalog.types.js';
import { ServiceUnavailableError } from '../../shared/errors/appError.js';

export class DatabaseClient {
  private static instance: DatabaseClient;
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private isConnected = false;
  private lastConnectAttempt = 0;

  private constructor() {}

  public static getInstance(): DatabaseClient {
    if (!DatabaseClient.instance) {
      DatabaseClient.instance = new DatabaseClient();
    }
    return DatabaseClient.instance;
  }

  public async connect(): Promise<void> {
    if (this.isConnected && this.db) return;
    this.lastConnectAttempt = Date.now();

    const client = new MongoClient(config.mongo.uri, {
      serverSelectionTimeoutMS: 3000,
    });

    try {
      await client.connect();
      const db = client.db(config.mongo.dbName);
      await db.command({ ping: 1 });

      const users = db.collection<UserRecord>('users');
      await users.createIndex({ email: 1 }, { unique: true });
      await users.createIndex({ id: 1 }, { unique: true });

      const contents = db.collection<ContentRecord>('contents');
      await contents.createIndex({ id: 1 }, { unique: true });
      await contents.createIndex(
        { streamKey: 1 },
        { unique: true, partialFilterExpression: { streamKey: { $type: 'string' } } }
      );
      await contents.createIndex({ status: 1, workerLeaseUntil: 1 });
      await contents.createIndex({ isLive: 1, liveState: 1, liveStartingUntil: 1 });
      await contents.createIndex({ rail: 1, status: 1, deletedAt: 1 });

      const outbox = db.collection<OutboxEventRecord>('outbox_events');
      await outbox.createIndex({ eventId: 1 }, { unique: true });
      await outbox.createIndex({ status: 1, nextRetryAt: 1, createdAt: 1 });
      await outbox.createIndex({ sentAt: 1 }, { expireAfterSeconds: 604800 });

      this.client = client;
      this.db = db;
      this.isConnected = true;
    } catch (err) {
      await client.close().catch(() => undefined);
      this.client = null;
      this.db = null;
      this.isConnected = false;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[Database] MongoDB unavailable — running in In-Memory fallback mode:', msg);
    }
  }

  public async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
    this.db = null;
    this.isConnected = false;
  }

  public getStatus(): boolean {
    return this.isConnected;
  }

  private async ensureDb(): Promise<Db | null> {
    if (!this.db && Date.now() - this.lastConnectAttempt > 15_000) {
      await this.connect();
    }
    return this.db;
  }

  public async getUsersCollection(): Promise<Collection<UserRecord> | null> {
    const db = await this.ensureDb();
    return db ? db.collection<UserRecord>('users') : null;
  }

  public async getContentsCollection(): Promise<Collection<ContentRecord> | null> {
    const db = await this.ensureDb();
    return db ? db.collection<ContentRecord>('contents') : null;
  }

  public async getOutboxCollection(): Promise<Collection<OutboxEventRecord> | null> {
    const db = await this.ensureDb();
    return db ? db.collection<OutboxEventRecord>('outbox_events') : null;
  }

  /**
   * Executes a multi-document ACID transaction on MongoDB Replica Set.
   * Fails fast with 503 when MongoDB is offline (never falls back to in-memory for writes/outbox).
   */
  public async withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    await this.ensureDb();
    if (!this.client || !this.db) {
      throw new ServiceUnavailableError('MongoDB replica set unavailable for transactional write');
    }

    const session = this.client.startSession();
    try {
      return await session.withTransaction(async () => fn(session));
    } finally {
      await session.endSession();
    }
  }
}

export const dbClient = DatabaseClient.getInstance();
