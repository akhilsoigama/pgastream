import crypto from 'node:crypto';
import { redisClient } from '../../core/redis/redis.client.js';

const BLOOM_KEY = 'pgastream:bf:emails';
const BLOOM_READY_KEY = 'pgastream:bf:emails:ready';
const BIT_SIZE = 1_048_576; // 128 KB bitset
const HASH_COUNT = 3;

export type BloomHydrator = () => Promise<string[]>;

/**
 * Self-healing L1 Email Bloom Filter (Redis SETBIT/GETBIT + In-Memory fallback).
 * Automatically re-hydrates from the database if Redis restarts or resets.
 */
export class EmailBloomFilter {
  private readonly memoryBits = new Uint8Array(BIT_SIZE / 8);
  private hydrator: BloomHydrator | null = null;
  private memoryHydrated = false;
  private inflightHydration: Promise<void> | null = null;

  private isRedisReady(): boolean {
    return redisClient.status === 'ready';
  }

  setHydrator(hydrator: BloomHydrator): void {
    this.hydrator = hydrator;
  }

  private getPositions(rawEmail: string): number[] {
    const email = rawEmail.trim().toLowerCase();
    const digest = crypto.createHash('sha256').update(email).digest();
    const h1 = digest.readUInt32BE(0);
    const h2 = digest.readUInt32BE(4) | 1; // Odd step guarantees full coverage mod 2^20

    const positions: number[] = [];
    for (let i = 0; i < HASH_COUNT; i++) {
      const combined = (h1 + Math.imul(i, h2)) >>> 0;
      positions.push(combined % BIT_SIZE);
    }
    return positions;
  }

  private setMemoryBit(pos: number): void {
    const byteIndex = pos >>> 3;
    const bitMask = 1 << (pos & 7);
    this.memoryBits[byteIndex] |= bitMask;
  }

  private getMemoryBit(pos: number): boolean {
    const byteIndex = pos >>> 3;
    const bitMask = 1 << (pos & 7);
    return (this.memoryBits[byteIndex] & bitMask) !== 0;
  }

  async ensureHydrated(force = false): Promise<number> {
    if (!this.hydrator) return 0;

    if (this.isRedisReady()) {
      if (!force) {
        const ready = await redisClient.get(BLOOM_READY_KEY);
        if (ready === '1') {
          this.memoryHydrated = true;
          return 0;
        }
      }
    } else if (!force && this.memoryHydrated) {
      return 0;
    }

    let hydratedCount = 0;
    if (!this.inflightHydration) {
      this.inflightHydration = (async () => {
        try {
          const emails = await this.hydrator!();
          hydratedCount = emails.length;
          await this.addBatch(emails);
          this.memoryHydrated = true;
          if (this.isRedisReady()) {
            await redisClient.set(BLOOM_READY_KEY, '1');
          }
        } finally {
          this.inflightHydration = null;
        }
      })();
    }

    await this.inflightHydration;
    return hydratedCount;
  }

  async add(rawEmail: string): Promise<void> {
    const positions = this.getPositions(rawEmail);
    for (const pos of positions) {
      this.setMemoryBit(pos);
    }

    if (this.isRedisReady()) {
      const pipeline = redisClient.pipeline();
      for (const pos of positions) {
        pipeline.setbit(BLOOM_KEY, pos, 1);
      }
      pipeline.set(BLOOM_READY_KEY, '1');
      await pipeline.exec();
    }
  }

  async addBatch(emails: string[]): Promise<void> {
    if (emails.length === 0) return;

    const allPositions: number[] = [];
    for (const email of emails) {
      const positions = this.getPositions(email);
      for (const pos of positions) {
        this.setMemoryBit(pos);
        allPositions.push(pos);
      }
    }

    if (this.isRedisReady()) {
      const pipeline = redisClient.pipeline();
      for (const pos of allPositions) {
        pipeline.setbit(BLOOM_KEY, pos, 1);
      }
      pipeline.set(BLOOM_READY_KEY, '1');
      await pipeline.exec();
    }
  }

  async mightContain(rawEmail: string): Promise<boolean> {
    await this.ensureHydrated();
    const positions = this.getPositions(rawEmail);

    if (this.isRedisReady()) {
      const pipeline = redisClient.pipeline();
      for (const pos of positions) {
        pipeline.getbit(BLOOM_KEY, pos);
      }
      const results = await pipeline.exec();
      if (!results) return true;
      const inRedis = results.every(([, bit]) => bit === 1);
      if (inRedis) return true;

      // Also check local memoryBits in case add() ran while Redis was reconnecting
      return positions.every((pos) => this.getMemoryBit(pos));
    }

    return positions.every((pos) => this.getMemoryBit(pos));
  }
}

export const emailBloomFilter = new EmailBloomFilter();
