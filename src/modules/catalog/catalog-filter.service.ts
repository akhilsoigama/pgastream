import crypto from 'node:crypto';
import { redisClient } from '../../core/redis/redis.client.js';
import { catalogRepository, isContentPlayable } from './catalog.repository.js';
import type { CatalogEventPayload, ContentRecord } from './catalog.types.js';

const FILTER_KEY_CF = 'pgastream:cf:catalog';
const FILTER_KEY_SET = 'pgastream:set:catalog:active_ids';
const LIVE_SET_KEY = 'pgastream:live:ids';
const READY_KEY = 'pgastream:cf:catalog:ready';
const LOCK_KEY = 'pgastream:lock:hydrate:catalog';
const DELTA_FILTER_KEY = 'pgastream:hydrate:delta:filter';
const DELTA_LIVE_KEY = 'pgastream:hydrate:delta:live';
const VER_KEY_PREFIX = 'pgastream:catalog:ver:redis:';
const ITEM_CACHE_PREFIX = 'pgastream:catalog:item:';
const PUBLIC_LIST_CACHE_KEY = 'pgastream:catalog:public:list';
const PROGRESS_KEY_PREFIX = 'pgastream:progress:job:';

const SET_FALLBACK_MAX_IDS = 100_000;
const HYDRATE_LOCK_TTL_MS = 60_000;
const HYDRATE_RENEW_INTERVAL_MS = 20_000;
const REDIS_VER_TTL_SEC = 7 * 24 * 60 * 60; // 7 days (>= 48h Kafka retention)
const ITEM_CACHE_TTL_SEC = 300; // 5m
const TOMBSTONE_TTL_SEC = 900; // 15m (> 5m cache TTL)
const PROGRESS_TTL_SEC = 86_400; // 24h

const LUA_RENEW_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`;

const LUA_RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const LUA_SWAP_HYDRATED = `
local lockKey = KEYS[1]
local tmpFilterKey = KEYS[2]
local prodFilterKey = KEYS[3]
local tmpLiveKey = KEYS[4]
local prodLiveKey = KEYS[5]
local readyKey = KEYS[6]
local deltaFilterKey = KEYS[7]
local deltaLiveKey = KEYS[8]

local token = ARGV[1]
local useCuckoo = ARGV[2]

if redis.call('GET', lockKey) ~= token then
  redis.call('DEL', tmpFilterKey, tmpLiveKey)
  return 0
end

if redis.call('EXISTS', tmpFilterKey) == 1 then
  redis.call('RENAME', tmpFilterKey, prodFilterKey)
else
  redis.call('DEL', prodFilterKey)
end

if redis.call('EXISTS', tmpLiveKey) == 1 then
  redis.call('RENAME', tmpLiveKey, prodLiveKey)
else
  redis.call('DEL', prodLiveKey)
end

local filterDeltas = redis.call('LRANGE', deltaFilterKey, 0, -1)
for _, entry in ipairs(filterDeltas) do
  local op = string.sub(entry, 1, 1)
  local id = string.sub(entry, 2)
  if op == '+' then
    if useCuckoo == '1' then
      redis.call('CF.ADDNX', prodFilterKey, id)
    else
      redis.call('SADD', prodFilterKey, id)
    end
  elseif op == '-' then
    if redis.call('EXISTS', prodFilterKey) == 1 then
      if useCuckoo == '1' then
        redis.call('CF.DEL', prodFilterKey, id)
      else
        redis.call('SREM', prodFilterKey, id)
      end
    end
  end
end

local liveDeltas = redis.call('LRANGE', deltaLiveKey, 0, -1)
for _, entry in ipairs(liveDeltas) do
  local op = string.sub(entry, 1, 1)
  local id = string.sub(entry, 2)
  if op == '+' then
    redis.call('SADD', prodLiveKey, id)
  elseif op == '-' then
    redis.call('SREM', prodLiveKey, id)
  end
end

redis.call('SET', readyKey, '1')
redis.call('DEL', lockKey, deltaFilterKey, deltaLiveKey)
return 1
`;

const LUA_SYNC_REDIS = `
local readyKey = KEYS[1]
local verKey = KEYS[2]
local filterKey = KEYS[3]
local liveSetKey = KEYS[4]
local lockKey = KEYS[5]
local deltaFilterKey = KEYS[6]
local deltaLiveKey = KEYS[7]
local itemCacheKey = KEYS[8]
local publicListKey = KEYS[9]

local contentId = ARGV[1]
local eventVer = tonumber(ARGV[2])
local isPlayable = ARGV[3]
local isLiveOnAir = ARGV[4]
local isDeleted = ARGV[5]
local itemJson = ARGV[6]
local verTtl = tonumber(ARGV[7])
local itemTtl = tonumber(ARGV[8])
local tombstoneTtl = tonumber(ARGV[9])
local useCuckoo = ARGV[10]
local forceColdSeed = ARGV[11]

if forceColdSeed ~= '1' and redis.call('EXISTS', readyKey) ~= 1 then
  return 'NOT_HYDRATED'
end

local curVerRaw = redis.call('GET', verKey)
if not curVerRaw and forceColdSeed ~= '1' then
  return 'COLD_MISS'
end

if curVerRaw and eventVer <= tonumber(curVerRaw) then
  return 'STALE'
end

redis.call('SET', verKey, tostring(eventVer), 'EX', verTtl)

local filterOp = '-'
if isPlayable == '1' and isDeleted ~= '1' then
  filterOp = '+'
  if useCuckoo == '1' then
    redis.call('CF.ADDNX', filterKey, contentId)
  else
    redis.call('SADD', filterKey, contentId)
  end
else
  if redis.call('EXISTS', filterKey) == 1 then
    if useCuckoo == '1' then
      redis.call('CF.DEL', filterKey, contentId)
    else
      redis.call('SREM', filterKey, contentId)
    end
  end
end

local liveOp = '-'
if isLiveOnAir == '1' and isDeleted ~= '1' then
  liveOp = '+'
  redis.call('SADD', liveSetKey, contentId)
else
  redis.call('SREM', liveSetKey, contentId)
end

if redis.call('EXISTS', lockKey) == 1 then
  redis.call('RPUSH', deltaFilterKey, filterOp .. contentId)
  redis.call('RPUSH', deltaLiveKey, liveOp .. contentId)
end

if isDeleted == '1' then
  redis.call('SET', itemCacheKey, itemJson, 'EX', tombstoneTtl)
else
  redis.call('SET', itemCacheKey, itemJson, 'EX', itemTtl)
end

redis.call('DEL', publicListKey)
return 'APPLIED'
`;

export interface JobProgressRecord {
  stage: string;
  percent: number;
  uploadVersion: number;
  transcodeAttempt: number;
  errorReason?: string;
  updatedAt: string;
}

class CatalogFilterService {
  private useCuckoo: boolean | null = null;
  private inflightHydration: Promise<number> | null = null;

  private isRedisReady(): boolean {
    return redisClient.status === 'ready';
  }

  private async supportsCuckoo(): Promise<boolean> {
    if (this.useCuckoo !== null) return this.useCuckoo;
    if (!this.isRedisReady()) return false;

    try {
      await redisClient.call('CF.EXISTS', '__pgastream_probe__', '0');
      this.useCuckoo = true;
    } catch {
      this.useCuckoo = false;
      console.warn(
        '[CatalogFilter] RedisBloom CF.* unavailable — using shared Redis SET fallback (capped at 100k IDs).'
      );
    }
    return this.useCuckoo;
  }

  private getProdFilterKey(useCuckoo: boolean): string {
    return useCuckoo ? FILTER_KEY_CF : FILTER_KEY_SET;
  }

  /**
   * Distributed-lock + temp-key + atomic Lua swap hydration.
   * Never marks READY sentinel before swap succeeds; renews lock every 20s and fences swap by token.
   */
  public async ensureHydrated(force = false): Promise<number> {
    if (!this.isRedisReady()) return 0;

    if (!force) {
      const ready = await redisClient.get(READY_KEY);
      if (ready === '1') return 0;
    }

    if (this.inflightHydration) {
      return this.inflightHydration;
    }

    this.inflightHydration = this.runDistributedHydration(force).finally(() => {
      this.inflightHydration = null;
    });
    return this.inflightHydration;
  }

  private async runDistributedHydration(force: boolean): Promise<number> {
    const token = crypto.randomUUID();
    const acquired = await redisClient.set(LOCK_KEY, token, 'PX', HYDRATE_LOCK_TTL_MS, 'NX');
    if (acquired !== 'OK') {
      return 0;
    }

    let lockLost = false;
    const renewTimer = setInterval(() => {
      redisClient
        .eval(LUA_RENEW_LOCK, 1, LOCK_KEY, token, String(HYDRATE_LOCK_TTL_MS))
        .then((res) => {
          if (Number(res) !== 1) lockLost = true;
        })
        .catch(() => {
          lockLost = true;
        });
    }, HYDRATE_RENEW_INTERVAL_MS);
    renewTimer.unref?.();

    const useCuckoo = await this.supportsCuckoo();
    const prodFilterKey = this.getProdFilterKey(useCuckoo);
    const tmpFilterKey = `${prodFilterKey}:tmp:${token}`;
    const tmpLiveKey = `${LIVE_SET_KEY}:tmp:${token}`;

    try {
      if (!force) {
        const ready = await redisClient.get(READY_KEY);
        if (ready === '1') {
          await redisClient.eval(LUA_RELEASE_LOCK, 1, LOCK_KEY, token);
          return 0;
        }
      }

      const items = await catalogRepository.listAllNonDeletedForCleanup();
      if (lockLost) {
        await redisClient.del(tmpFilterKey, tmpLiveKey);
        return 0;
      }

      const playableIds: string[] = [];
      const liveIds: string[] = [];
      for (const item of items) {
        if (isContentPlayable(item)) playableIds.push(item.id);
        if (item.status !== 'DELETED' && item.type === 'live' && item.isLive && item.liveState === 'LIVE') {
          liveIds.push(item.id);
        }
      }

      if (!useCuckoo && playableIds.length > SET_FALLBACK_MAX_IDS) {
        console.warn(
          `[CatalogFilter] Active IDs (${playableIds.length}) exceed SET fallback cap (${SET_FALLBACK_MAX_IDS}); bypassing filter population.`
        );
        await redisClient.del(tmpFilterKey, tmpLiveKey);
        await redisClient.eval(LUA_RELEASE_LOCK, 1, LOCK_KEY, token);
        return 0;
      }

      if (useCuckoo && playableIds.length > 0) {
        const capacity = Math.max(1024, playableIds.length * 2);
        await redisClient.call('CF.RESERVE', tmpFilterKey, String(capacity)).catch(() => undefined);
      }

      const batchSize = 500;
      for (let i = 0; i < playableIds.length; i += batchSize) {
        if (lockLost) {
          await redisClient.del(tmpFilterKey, tmpLiveKey);
          return 0;
        }
        const batch = playableIds.slice(i, i + batchSize);
        const pipeline = redisClient.pipeline();
        for (const id of batch) {
          if (useCuckoo) {
            pipeline.call('CF.ADDNX', tmpFilterKey, id);
          } else {
            pipeline.sadd(tmpFilterKey, id);
          }
        }
        await pipeline.exec();
      }

      if (liveIds.length > 0) {
        for (let i = 0; i < liveIds.length; i += batchSize) {
          if (lockLost) {
            await redisClient.del(tmpFilterKey, tmpLiveKey);
            return 0;
          }
          await redisClient.sadd(tmpLiveKey, ...liveIds.slice(i, i + batchSize));
        }
      }

      // Seed per-item Redis version keys (only if higher than existing) for fast path sync
      const verPipeline = redisClient.pipeline();
      for (const item of items) {
        verPipeline.set(`${VER_KEY_PREFIX}${item.id}`, String(item.catalogVersion), 'EX', REDIS_VER_TTL_SEC, 'NX');
      }
      await verPipeline.exec();

      if (lockLost) {
        await redisClient.del(tmpFilterKey, tmpLiveKey);
        return 0;
      }

      const swapped = await redisClient.eval(
        LUA_SWAP_HYDRATED,
        8,
        LOCK_KEY,
        tmpFilterKey,
        prodFilterKey,
        tmpLiveKey,
        LIVE_SET_KEY,
        READY_KEY,
        DELTA_FILTER_KEY,
        DELTA_LIVE_KEY,
        token,
        useCuckoo ? '1' : '0'
      );

      if (Number(swapped) !== 1) {
        await redisClient.del(tmpFilterKey, tmpLiveKey);
        return 0;
      }

      await redisClient.del(PUBLIC_LIST_CACHE_KEY);
      return playableIds.length;
    } catch (err) {
      await redisClient.del(tmpFilterKey, tmpLiveKey).catch(() => undefined);
      await redisClient.eval(LUA_RELEASE_LOCK, 1, LOCK_KEY, token).catch(() => undefined);
      throw err;
    } finally {
      clearInterval(renewTimer);
    }
  }

  /**
   * Independent Redis Sink for Kafka Sync Worker (1 RTT hot path, 0 DB reads).
   * Handles NOT_HYDRATED -> hydrate first, COLD_MISS -> fetch & apply latest Mongo dbDoc.
   */
  public async syncEvent(payload: CatalogEventPayload): Promise<'APPLIED' | 'STALE' | 'OFFLINE'> {
    if (!this.isRedisReady()) {
      return 'OFFLINE';
    }

    const useCuckoo = await this.supportsCuckoo();
    const filterKey = this.getProdFilterKey(useCuckoo);

    const execLua = async (data: {
      id: string;
      catalogVersion: number;
      isPlayable: boolean;
      isLiveOnAir: boolean;
      isDeleted: boolean;
      itemJson: string;
      forceColdSeed: boolean;
    }): Promise<string> => {
      const res = await redisClient.eval(
        LUA_SYNC_REDIS,
        9,
        READY_KEY,
        `${VER_KEY_PREFIX}${data.id}`,
        filterKey,
        LIVE_SET_KEY,
        LOCK_KEY,
        DELTA_FILTER_KEY,
        DELTA_LIVE_KEY,
        `${ITEM_CACHE_PREFIX}${data.id}`,
        PUBLIC_LIST_CACHE_KEY,
        data.id,
        String(data.catalogVersion),
        data.isPlayable ? '1' : '0',
        data.isLiveOnAir ? '1' : '0',
        data.isDeleted ? '1' : '0',
        data.itemJson,
        String(REDIS_VER_TTL_SEC),
        String(ITEM_CACHE_TTL_SEC),
        String(TOMBSTONE_TTL_SEC),
        useCuckoo ? '1' : '0',
        data.forceColdSeed ? '1' : '0'
      );
      return String(res);
    };

    const isDeleted = payload.status === 'DELETED';
    const isLiveOnAir =
      !isDeleted && payload.type === 'live' && payload.isLive && payload.liveState === 'LIVE';
    const isPlayable =
      !isDeleted && ((payload.type === 'movie' && payload.status === 'READY') || isLiveOnAir);

    const initialInput = {
      id: payload.contentId,
      catalogVersion: payload.catalogVersion,
      isPlayable,
      isLiveOnAir,
      isDeleted,
      itemJson: JSON.stringify(payload),
      forceColdSeed: false,
    };

    let result = await execLua(initialInput);

    if (result === 'NOT_HYDRATED') {
      await this.ensureHydrated(false);
      result = await execLua(initialInput);
    }

    if (result === 'COLD_MISS') {
      const latestDoc = await catalogRepository.findById(payload.contentId);
      if (!latestDoc) return 'STALE';

      const docDeleted = latestDoc.status === 'DELETED';
      const docLiveOnAir =
        !docDeleted && latestDoc.type === 'live' && latestDoc.isLive && latestDoc.liveState === 'LIVE';
      const docPlayable = isContentPlayable(latestDoc);

      result = await execLua({
        id: latestDoc.id,
        catalogVersion: latestDoc.catalogVersion,
        isPlayable: docPlayable,
        isLiveOnAir: docLiveOnAir,
        isDeleted: docDeleted,
        itemJson: JSON.stringify(latestDoc),
        forceColdSeed: true,
      });
    }

    return result === 'STALE' ? 'STALE' : 'APPLIED';
  }

  public async mightContain(contentId: string): Promise<boolean> {
    if (!this.isRedisReady()) return true;
    const ready = await redisClient.get(READY_KEY);
    if (ready !== '1') return true; // Bypass while hydrating (zero false-404)

    const useCuckoo = await this.supportsCuckoo();
    const filterKey = this.getProdFilterKey(useCuckoo);

    try {
      if (useCuckoo) {
        const res = await redisClient.call('CF.EXISTS', filterKey, contentId);
        return Number(res) === 1;
      }
      const res = await redisClient.sismember(filterKey, contentId);
      return Number(res) === 1;
    } catch {
      return true;
    }
  }

  public async getPublicListCache(): Promise<ContentRecord[] | null> {
    if (!this.isRedisReady()) return null;
    try {
      const raw = await redisClient.get(PUBLIC_LIST_CACHE_KEY);
      return raw ? (JSON.parse(raw) as ContentRecord[]) : null;
    } catch {
      return null;
    }
  }

  public async setPublicListCache(items: ContentRecord[]): Promise<void> {
    if (!this.isRedisReady()) return;
    try {
      await redisClient.set(PUBLIC_LIST_CACHE_KEY, JSON.stringify(items), 'EX', ITEM_CACHE_TTL_SEC);
    } catch {
      // Non-critical cache write
    }
  }

  public async invalidatePublicListCache(): Promise<void> {
    if (!this.isRedisReady()) return;
    try {
      await redisClient.del(PUBLIC_LIST_CACHE_KEY);
    } catch {
      // Non-critical
    }
  }

  public async setJobProgress(contentId: string, progress: JobProgressRecord): Promise<void> {
    if (!this.isRedisReady()) return;
    const key = `${PROGRESS_KEY_PREFIX}${contentId}`;
    try {
      const pipeline = redisClient.pipeline();
      pipeline.hset(key, {
        stage: progress.stage,
        percent: String(progress.percent),
        uploadVersion: String(progress.uploadVersion),
        transcodeAttempt: String(progress.transcodeAttempt),
        errorReason: progress.errorReason ?? '',
        updatedAt: progress.updatedAt,
      });
      pipeline.expire(key, PROGRESS_TTL_SEC);
      await pipeline.exec();
    } catch {
      // Non-critical progress telemetry
    }
  }

  public async getJobProgress(contentId: string): Promise<JobProgressRecord | null> {
    if (!this.isRedisReady()) return null;
    try {
      const data = await redisClient.hgetall(`${PROGRESS_KEY_PREFIX}${contentId}`);
      if (!data || !data.stage) return null;
      return {
        stage: data.stage,
        percent: Number(data.percent) || 0,
        uploadVersion: Number(data.uploadVersion) || 0,
        transcodeAttempt: Number(data.transcodeAttempt) || 0,
        ...(data.errorReason ? { errorReason: data.errorReason } : {}),
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }
}

export const catalogFilterService = new CatalogFilterService();
