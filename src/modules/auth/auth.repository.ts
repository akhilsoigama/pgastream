import { Collection, MongoServerError, WithId } from 'mongodb';
import { config } from '../../config/env.js';
import { dbClient } from '../../core/database/db.client.js';
import { ConflictError, ServiceUnavailableError } from '../../shared/errors/appError.js';
import { UserProfile, UserRecord } from './auth.types.js';

/**
 * Repository abstraction backed by Docker MongoDB with automatic In-Memory fallback
 * when MongoDB is offline in local development.
 */
export interface IAuthRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(user: UserRecord): Promise<UserRecord>;
  markVerified(userId: string): Promise<UserRecord | null>;
  setPasswordHash(userId: string, passwordHash: string): Promise<UserRecord | null>;
  linkGoogleAccount(userId: string, googleId: string): Promise<UserRecord | null>;
  addProfile(userId: string, profile: UserProfile): Promise<UserRecord | null>;
  listAllEmails(): Promise<string[]>;
}

function stripMongoId(doc: WithId<UserRecord> | null): UserRecord | null {
  if (!doc) return null;
  const { _id: _ignored, ...clean } = doc;
  return clean;
}

class HybridMongoAuthRepository implements IAuthRepository {
  private readonly usersById = new Map<string, UserRecord>();
  private readonly userIdByEmail = new Map<string, string>();

  /**
   * Production must never fall back to stale per-process memory Maps on Mongo outages.
   */
  private async getUsersCollectionStrict(): Promise<Collection<UserRecord> | null> {
    const users = await dbClient.getUsersCollection();
    if (users) return users;
    if (config.env === 'production') {
      throw new ServiceUnavailableError('Authentication database temporarily unavailable');
    }
    return null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const users = await this.getUsersCollectionStrict();
    if (users) {
      return stripMongoId(await users.findOne({ email: normalizedEmail }));
    }

    const id = this.userIdByEmail.get(normalizedEmail);
    if (!id) return null;
    return this.usersById.get(id) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const users = await this.getUsersCollectionStrict();
    if (users) {
      return stripMongoId(await users.findOne({ id }));
    }
    return this.usersById.get(id) ?? null;
  }

  async create(user: UserRecord): Promise<UserRecord> {
    const normalizedEmail = user.email.trim().toLowerCase();
    const record: UserRecord = { ...user, email: normalizedEmail };

    const users = await this.getUsersCollectionStrict();
    if (users) {
      try {
        await users.insertOne({ ...record });
        return record;
      } catch (err) {
        if (err instanceof MongoServerError && err.code === 11000) {
          throw new ConflictError('Email is already registered');
        }
        throw err;
      }
    }

    if (this.userIdByEmail.has(normalizedEmail)) {
      throw new ConflictError('Email is already registered');
    }
    this.usersById.set(record.id, record);
    this.userIdByEmail.set(normalizedEmail, record.id);
    return record;
  }

  async markVerified(userId: string): Promise<UserRecord | null> {
    const updatedAt = new Date().toISOString();
    const users = await this.getUsersCollectionStrict();
    if (users) {
      const updated = await users.findOneAndUpdate(
        { id: userId },
        { $set: { isVerified: true, updatedAt } },
        { returnDocument: 'after' }
      );
      return stripMongoId(updated);
    }

    const user = this.usersById.get(userId);
    if (!user) return null;
    user.isVerified = true;
    user.updatedAt = updatedAt;
    return user;
  }

  async setPasswordHash(userId: string, passwordHash: string): Promise<UserRecord | null> {
    const updatedAt = new Date().toISOString();
    const users = await this.getUsersCollectionStrict();
    if (users) {
      const updated = await users.findOneAndUpdate(
        { id: userId },
        { $set: { passwordHash, updatedAt } },
        { returnDocument: 'after' }
      );
      return stripMongoId(updated);
    }

    const user = this.usersById.get(userId);
    if (!user) return null;
    user.passwordHash = passwordHash;
    user.updatedAt = updatedAt;
    return user;
  }

  async linkGoogleAccount(userId: string, googleId: string): Promise<UserRecord | null> {
    const updatedAt = new Date().toISOString();
    const users = await this.getUsersCollectionStrict();
    if (users) {
      const updated = await users.findOneAndUpdate(
        { id: userId },
        { $set: { googleId, isVerified: true, updatedAt } },
        { returnDocument: 'after' }
      );
      return stripMongoId(updated);
    }

    const user = this.usersById.get(userId);
    if (!user) return null;
    user.googleId = googleId;
    user.isVerified = true;
    user.updatedAt = updatedAt;
    return user;
  }

  async addProfile(userId: string, profile: UserProfile): Promise<UserRecord | null> {
    const updatedAt = new Date().toISOString();
    const users = await this.getUsersCollectionStrict();
    if (users) {
      const updated = await users.findOneAndUpdate(
        { id: userId },
        { $push: { profiles: profile }, $set: { updatedAt } },
        { returnDocument: 'after' }
      );
      return stripMongoId(updated);
    }

    const user = this.usersById.get(userId);
    if (!user) return null;
    user.profiles.push(profile);
    user.updatedAt = updatedAt;
    return user;
  }

  async listAllEmails(): Promise<string[]> {
    const users = await this.getUsersCollectionStrict();
    if (users) {
      const docs = await users.find({}, { projection: { email: 1, _id: 0 } }).toArray();
      return docs.map((d) => d.email);
    }
    return [...this.userIdByEmail.keys()];
  }
}

export const authRepository: IAuthRepository = new HybridMongoAuthRepository();
