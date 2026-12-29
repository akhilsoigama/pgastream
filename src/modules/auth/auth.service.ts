import crypto from 'node:crypto';
import argon2 from 'argon2';
import { config } from '../../config/env.js';
import { redisClient } from '../../core/redis/redis.client.js';
import { mailAdapter } from '../../integrations/mail/mail.interface.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/appError.js';
import { authRepository } from './auth.repository.js';
import { emailBloomFilter } from './email-bloom.filter.js';
import {
  AuthTokens,
  CreateProfileBody,
  GoogleCallbackQuery,
  JwtPayload,
  LoginBody,
  PublicUser,
  RegisterBody,
  ResetPasswordBody,
  SetPasswordBody,
  SubscriptionPlan,
  UserProfile,
  UserRecord,
  UserRole,
  VerifyOtpBody,
} from './auth.types.js';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MB RAM per hash to resist GPU/ASIC attacks
  timeCost: 3,
  parallelism: 1, // Single thread per hash to keep 2-core event loops responsive
};

const DEVICE_LIMITS: Record<SubscriptionPlan, number> = {
  FREE: 1,
  VIP: 2,
  PREMIUM: 4,
};

const OTP_TTL_SECONDS = 300; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_SECONDS = 30; // 1 req / 30s
const LOGIN_RATE_LIMIT_MAX = 5;
const LOGIN_RATE_LIMIT_WINDOW_SEC = 60;
const OAUTH_STATE_TTL_SECONDS = 300;
const OAUTH_TICKET_TTL_SECONDS = 60;

interface OtpPayload {
  hash: string;
  attempts: number;
}

interface PendingSignupPayload {
  email: string;
  name: string;
  passwordHash: string;
  hash: string;
  attempts: number;
}

interface RefreshTokenRecord {
  userId: string;
  deviceId: string;
}

interface GoogleTicketPayload {
  user: PublicUser;
  tokens: AuthTokens;
}

function parseDurationToSeconds(duration: string, fallbackSeconds: number): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) return fallbackSeconds;
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return value * multipliers[unit];
}

/**
 * Hybrid Redis + In-Memory state store for Auth sessions, Pending Signups, OTPs, and Rate Limits.
 * Keeps PgaStream functional even when local Redis is offline.
 */
const ADMIN_MAX_DEVICES = 3;

function isAdminDevice(deviceId: string): boolean {
  return deviceId.startsWith('admin-');
}

function deviceKeyFor(userId: string, deviceId: string): string {
  return isAdminDevice(deviceId)
    ? `pgastream:admin_devices:${userId}`
    : `pgastream:devices:${userId}`;
}

class AuthStateStore {
  private readonly memoryKV = new Map<string, { value: string; expiresAt: number }>();
  private readonly memoryDevices = new Map<string, Map<string, number>>();
  private readonly memoryAdminDevices = new Map<string, Map<string, number>>();

  private isRedisReady(): boolean {
    return redisClient.status === 'ready';
  }

  private getMemoryEntry(key: string): string | null {
    const entry = this.memoryKV.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryKV.delete(key);
      return null;
    }
    return entry.value;
  }

  async get(key: string): Promise<string | null> {
    if (this.isRedisReady()) {
      return redisClient.get(key);
    }
    return this.getMemoryEntry(key);
  }

  async setEx(key: string, ttlSeconds: number, value: string): Promise<void> {
    if (this.isRedisReady()) {
      await redisClient.set(key, value, 'EX', ttlSeconds);
      return;
    }
    this.memoryKV.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async del(key: string): Promise<void> {
    if (this.isRedisReady()) {
      await redisClient.del(key);
      return;
    }
    this.memoryKV.delete(key);
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    if (this.isRedisReady()) {
      const count = await redisClient.incr(key);
      if (count === 1) {
        await redisClient.expire(key, ttlSeconds);
      }
      return count;
    }
    const current = this.getMemoryEntry(key);
    const next = current ? Number(current) + 1 : 1;
    const existingExpiry = this.memoryKV.get(key)?.expiresAt ?? Date.now() + ttlSeconds * 1000;
    this.memoryKV.set(key, { value: String(next), expiresAt: existingExpiry });
    return next;
  }

  async registerDevice(userId: string, deviceId: string, maxDevices: number, ttlSeconds: number): Promise<void> {
    const now = Date.now();
    const limit = isAdminDevice(deviceId) ? ADMIN_MAX_DEVICES : maxDevices;

    if (this.isRedisReady()) {
      const key = deviceKeyFor(userId, deviceId);
      await redisClient.zadd(key, now, deviceId);
      const count = await redisClient.zcard(key);
      if (count > limit) {
        await redisClient.zremrangebyrank(key, 0, count - limit - 1);
      }
      await redisClient.expire(key, ttlSeconds);
      return;
    }

    const bucket = isAdminDevice(deviceId) ? this.memoryAdminDevices : this.memoryDevices;
    let devices = bucket.get(userId);
    if (!devices) {
      devices = new Map<string, number>();
      bucket.set(userId, devices);
    }
    devices.set(deviceId, now);

    if (devices.size > limit) {
      const sorted = [...devices.entries()].sort((a, b) => a[1] - b[1]);
      const excess = sorted.length - limit;
      for (let i = 0; i < excess; i++) {
        devices.delete(sorted[i][0]);
      }
    }
  }

  async isDeviceActive(userId: string, deviceId: string): Promise<boolean> {
    if (this.isRedisReady()) {
      const score = await redisClient.zscore(deviceKeyFor(userId, deviceId), deviceId);
      return score !== null;
    }
    const bucket = isAdminDevice(deviceId) ? this.memoryAdminDevices : this.memoryDevices;
    return bucket.get(userId)?.has(deviceId) ?? false;
  }

  async listDevices(userId: string): Promise<string[]> {
    if (this.isRedisReady()) {
      return redisClient.zrange(`pgastream:devices:${userId}`, 0, -1);
    }
    return [...(this.memoryDevices.get(userId)?.keys() ?? [])];
  }

  async removeDevice(userId: string, deviceId: string): Promise<void> {
    if (this.isRedisReady()) {
      await redisClient.zrem(deviceKeyFor(userId, deviceId), deviceId);
      return;
    }
    const bucket = isAdminDevice(deviceId) ? this.memoryAdminDevices : this.memoryDevices;
    bucket.get(userId)?.delete(deviceId);
  }
}

export type SignAccessTokenFn = (payload: JwtPayload) => string;

export class AuthService {
  private readonly store = new AuthStateStore();
  private readonly refreshTtlSeconds = parseDurationToSeconds(config.jwt.refreshExpiresIn, 7 * 86400);

  private resolveUserRole(user: Pick<UserRecord, 'email' | 'role'>): UserRole {
    const email = user.email.trim().toLowerCase();
    if (user.role === 'ADMIN' || config.adminEmails.includes(email)) {
      return 'ADMIN';
    }
    return 'USER';
  }

  private assertAdminUser(user: Pick<UserRecord, 'email' | 'role'>): void {
    if (this.resolveUserRole(user) !== 'ADMIN') {
      throw new AppError(
        'Admin access required. Add this email to ADMIN_EMAILS in .env to authorize Studio access.',
        403
      );
    }
  }

  private toPublicUser(user: UserRecord): PublicUser {
    const { passwordHash, ...publicUser } = user;
    return {
      ...publicUser,
      role: this.resolveUserRole(user),
      hasPassword: Boolean(passwordHash),
    };
  }

  private hashOtp(email: string, otp: string): string {
    return crypto.createHash('sha256').update(`${email}:${otp}`).digest('hex');
  }

  private hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private safeCompareHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private async findUserByEmailWithBloom(email: string): Promise<UserRecord | null> {
    const mightExist = await emailBloomFilter.mightContain(email);
    if (!mightExist) {
      return null;
    }
    return authRepository.findByEmail(email);
  }

  private async createVerifiedUser(user: UserRecord): Promise<UserRecord> {
    const created = await authRepository.create(user);
    // Write-through sync so every new DB user is immediately known to L1 Bloom Filter
    await emailBloomFilter.add(created.email);
    return created;
  }

  private async assertAndVerifyOtpRecord<T extends OtpPayload>(
    redisKey: string,
    record: T,
    email: string,
    rawOtp: string
  ): Promise<void> {
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await this.store.del(redisKey);
      throw new AppError('Maximum OTP attempts exceeded. Please request a new OTP.', 429);
    }

    const candidateHash = this.hashOtp(email, rawOtp.trim());
    if (!this.safeCompareHex(candidateHash, record.hash)) {
      record.attempts += 1;
      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        await this.store.del(redisKey);
        throw new AppError('Maximum OTP attempts exceeded. Please request a new OTP.', 429);
      }
      await this.store.setEx(redisKey, OTP_TTL_SECONDS, JSON.stringify(record));
      throw new UnauthorizedError(`Invalid OTP. ${OTP_MAX_ATTEMPTS - record.attempts} attempts remaining.`);
    }

    // One-time use: delete OTP immediately after successful match
    await this.store.del(redisKey);
  }

  private async dispatchOtpEmail(email: string, otp: string): Promise<{ expiresInSeconds: number; otpPreview?: string }> {
    await this.store.setEx(`pgastream:rl:otp:${email}`, OTP_COOLDOWN_SECONDS, '1');
    const mailResult = await mailAdapter.sendOtpEmail(email, otp);

    return {
      expiresInSeconds: OTP_TTL_SECONDS,
      ...(config.env === 'development' && mailResult.mode === 'local-preview' ? { otpPreview: otp } : {}),
    };
  }

  private async issueSessionTokens(
    user: UserRecord,
    rawDeviceId: string | undefined,
    signAccessToken: SignAccessTokenFn
  ): Promise<AuthTokens> {
    const deviceId = rawDeviceId?.trim() || `dev_${crypto.randomBytes(6).toString('hex')}`;
    const maxDevices = DEVICE_LIMITS[user.plan];

    await this.store.registerDevice(user.id, deviceId, maxDevices, this.refreshTtlSeconds);

    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      role: this.resolveUserRole(user),
      profileId: user.activeProfileId,
      plan: user.plan,
      deviceId,
      jti: crypto.randomUUID(),
      type: 'access',
    };

    const accessToken = signAccessToken(payload);
    const refreshToken = crypto.randomBytes(40).toString('hex');
    const refreshHash = this.hashRefreshToken(refreshToken);

    const rtRecord: RefreshTokenRecord = { userId: user.id, deviceId };
    await this.store.setEx(`pgastream:rt:${refreshHash}`, this.refreshTtlSeconds, JSON.stringify(rtRecord));

    return {
      accessToken,
      refreshToken,
      expiresIn: config.jwt.expiresIn,
      deviceId,
    };
  }

  async register(body: RegisterBody): Promise<{
    email: string;
    pendingVerification: boolean;
    expiresInSeconds: number;
    otpPreview?: string;
  }> {
    const email = body.email.trim().toLowerCase();
    const existing = await this.findUserByEmailWithBloom(email);
    if (existing) {
      throw new ConflictError('Email is already registered');
    }

    const cooldownKey = `pgastream:rl:otp:${email}`;
    const inCooldown = await this.store.get(cooldownKey);
    if (inCooldown) {
      throw new AppError(`Please wait ${OTP_COOLDOWN_SECONDS} seconds before requesting another OTP`, 429);
    }

    const passwordHash = await argon2.hash(body.password, ARGON2_OPTIONS);
    const otp = String(crypto.randomInt(100000, 1000000));

    // Store unverified signup ONLY in Redis (5 min TTL) — prevents DB pollution from fake/random emails
    const pendingPayload: PendingSignupPayload = {
      email,
      name: body.name?.trim() || 'Main',
      passwordHash,
      hash: this.hashOtp(email, otp),
      attempts: 0,
    };
    await this.store.setEx(`pgastream:pending_signup:${email}`, OTP_TTL_SECONDS, JSON.stringify(pendingPayload));

    const dispatch = await this.dispatchOtpEmail(email, otp);

    return {
      email,
      pendingVerification: true,
      expiresInSeconds: dispatch.expiresInSeconds,
      ...(dispatch.otpPreview ? { otpPreview: dispatch.otpPreview } : {}),
    };
  }

  async sendOtp(
    rawEmail: string,
    bypassCooldown = false,
    options?: { requireAdmin?: boolean }
  ): Promise<{ expiresInSeconds: number; otpPreview?: string }> {
    const email = rawEmail.trim().toLowerCase();
    const cooldownKey = `pgastream:rl:otp:${email}`;
    if (!bypassCooldown) {
      const inCooldown = await this.store.get(cooldownKey);
      if (inCooldown) {
        throw new AppError(`Please wait ${OTP_COOLDOWN_SECONDS} seconds before requesting another OTP`, 429);
      }
    }

    const user = await this.findUserByEmailWithBloom(email);
    if (options?.requireAdmin) {
      if (!user) {
        throw new AppError(
          'Admin account not found or unauthorized. Register first and add this email to ADMIN_EMAILS in .env.',
          403
        );
      }
      this.assertAdminUser(user);
    }

    if (user) {
      const otp = String(crypto.randomInt(100000, 1000000));
      const otpPayload: OtpPayload = {
        hash: this.hashOtp(email, otp),
        attempts: 0,
      };
      await this.store.setEx(`pgastream:otp:${email}`, OTP_TTL_SECONDS, JSON.stringify(otpPayload));
      return this.dispatchOtpEmail(email, otp);
    }

    const pendingKey = `pgastream:pending_signup:${email}`;
    const pendingRaw = await this.store.get(pendingKey);
    if (!pendingRaw) {
      throw new NotFoundError('User');
    }

    const pending: PendingSignupPayload = JSON.parse(pendingRaw);
    const otp = String(crypto.randomInt(100000, 1000000));
    pending.hash = this.hashOtp(email, otp);
    pending.attempts = 0;
    await this.store.setEx(pendingKey, OTP_TTL_SECONDS, JSON.stringify(pending));
    return this.dispatchOtpEmail(email, otp);
  }

  async verifyOtp(
    body: VerifyOtpBody,
    signAccessToken: SignAccessTokenFn,
    options?: { requireAdmin?: boolean }
  ): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    const email = body.email.trim().toLowerCase();
    const otpKey = `pgastream:otp:${email}`;
    const otpRaw = await this.store.get(otpKey);

    if (otpRaw) {
      const existing = await authRepository.findByEmail(email);
      if (!existing) {
        throw new NotFoundError('User');
      }
      if (options?.requireAdmin) {
        this.assertAdminUser(existing);
      }

      const record: OtpPayload = JSON.parse(otpRaw);
      await this.assertAndVerifyOtpRecord(otpKey, record, email, body.otp);

      const verifiedUser = existing.isVerified
        ? existing
        : (await authRepository.markVerified(existing.id)) ?? existing;
      const tokens = await this.issueSessionTokens(verifiedUser, body.deviceId, signAccessToken);

      return {
        user: this.toPublicUser(verifiedUser),
        tokens,
      };
    }

    if (options?.requireAdmin) {
      throw new BadRequestError('OTP expired or not requested');
    }

    const pendingKey = `pgastream:pending_signup:${email}`;
    const pendingRaw = await this.store.get(pendingKey);
    if (!pendingRaw) {
      throw new BadRequestError('OTP expired or not requested');
    }

    const pending: PendingSignupPayload = JSON.parse(pendingRaw);
    await this.assertAndVerifyOtpRecord(pendingKey, pending, email, body.otp);

    // Promote pending Redis signup to permanent MongoDB account only after OTP succeeds
    const profileId = `prof_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const createdUser = await this.createVerifiedUser({
      id: `usr_${crypto.randomUUID()}`,
      email: pending.email,
      passwordHash: pending.passwordHash,
      authProvider: 'local',
      plan: 'FREE',
      isVerified: true,
      activeProfileId: profileId,
      profiles: [
        {
          id: profileId,
          name: pending.name,
          isKids: false,
        },
      ],
      createdAt: now,
      updatedAt: now,
    });

    const tokens = await this.issueSessionTokens(createdUser, body.deviceId, signAccessToken);
    return {
      user: this.toPublicUser(createdUser),
      tokens,
    };
  }

  async login(
    body: LoginBody,
    _signAccessToken: SignAccessTokenFn,
    options?: { requireAdmin?: boolean }
  ): Promise<{ user: PublicUser; tokens?: AuthTokens; otpRequired: boolean; otpPreview?: string }> {
    const email = body.email.trim().toLowerCase();
    const rateKey = `pgastream:rl:login:${email}`;
    const attempts = await this.store.incrementWithTtl(rateKey, LOGIN_RATE_LIMIT_WINDOW_SEC);

    if (attempts > LOGIN_RATE_LIMIT_MAX) {
      throw new AppError('Too many login attempts. Please try again after 60 seconds.', 429);
    }

    const user = await this.findUserByEmailWithBloom(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedError(
        'No password is set for this Google account yet. Sign in with Google to set one in My Space, or use Forgot password.'
      );
    }

    const validPassword = await argon2.verify(user.passwordHash, body.password);
    if (!validPassword) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (options?.requireAdmin) {
      this.assertAdminUser(user);
    }

    await this.store.del(rateKey);

    // Enforce 2-step OTP on every login after Argon2id password verification succeeds
    const otpResult = await this.sendOtp(email, true, options);
    return {
      user: this.toPublicUser(user),
      otpRequired: true,
      ...(otpResult.otpPreview ? { otpPreview: otpResult.otpPreview } : {}),
    };
  }

  async loginAdmin(
    body: LoginBody,
    signAccessToken: SignAccessTokenFn
  ): Promise<{ user: PublicUser; tokens?: AuthTokens; otpRequired: boolean; otpPreview?: string }> {
    return this.login(body, signAccessToken, { requireAdmin: true });
  }

  async sendAdminOtp(rawEmail: string): Promise<{ expiresInSeconds: number; otpPreview?: string }> {
    return this.sendOtp(rawEmail, false, { requireAdmin: true });
  }

  async verifyAdminOtp(
    body: VerifyOtpBody,
    signAccessToken: SignAccessTokenFn
  ): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    return this.verifyOtp(body, signAccessToken, { requireAdmin: true });
  }

  async startGoogleAuth(): Promise<string> {
    if (!config.google.clientId || !config.google.clientSecret) {
      throw new AppError(
        'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.',
        503
      );
    }

    const state = crypto.randomBytes(24).toString('hex');
    await this.store.setEx(`pgastream:oauth_state:${state}`, OAUTH_STATE_TTL_SECONDS, '1');

    const params = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: config.google.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleCallback(query: GoogleCallbackQuery, signAccessToken: SignAccessTokenFn): Promise<string> {
    const loginErrorRedirect = (msg: string) =>
      `${config.frontendUrl}/login?error=${encodeURIComponent(msg)}`;

    if (query.error || !query.code || !query.state) {
      return loginErrorRedirect('Google sign-in was cancelled or returned an invalid response.');
    }

    if (!config.google.clientId || !config.google.clientSecret) {
      return loginErrorRedirect('Google OAuth is not configured on the server.');
    }

    const stateKey = `pgastream:oauth_state:${query.state}`;
    const validState = await this.store.get(stateKey);
    if (!validState) {
      return loginErrorRedirect('Google OAuth state expired or invalid. Please try again.');
    }
    await this.store.del(stateKey);

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: query.code,
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        redirect_uri: config.google.redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return loginErrorRedirect('Failed to verify Google authorization code.');
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return loginErrorRedirect('Google did not return a valid access token.');
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!profileRes.ok) {
      return loginErrorRedirect('Unable to fetch your verified Google profile.');
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.email || !profile.email_verified || !profile.sub) {
      return loginErrorRedirect('Your Google email is missing or not verified.');
    }

    const email = profile.email.trim().toLowerCase();
    let user = await this.findUserByEmailWithBloom(email);

    // Verified Google Account Linking: allow linking verified Google identity onto an existing account
    if (user) {
      if (user.googleId && user.googleId !== profile.sub) {
        return loginErrorRedirect(
          'This email is already linked to a different Google account.'
        );
      }
      if (!user.googleId) {
        user = (await authRepository.linkGoogleAccount(user.id, profile.sub)) ?? user;
      }
    }

    if (!user) {
      await this.store.del(`pgastream:pending_signup:${email}`);
      const profileId = `prof_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();

      user = await this.createVerifiedUser({
        id: `usr_${crypto.randomUUID()}`,
        email,
        authProvider: 'google',
        googleId: profile.sub,
        plan: 'FREE',
        isVerified: true,
        activeProfileId: profileId,
        profiles: [
          {
            id: profileId,
            name: profile.name?.trim() || 'Main',
            isKids: false,
          },
        ],
        createdAt: now,
        updatedAt: now,
      });
    }

    const tokens = await this.issueSessionTokens(user, 'web-google', signAccessToken);
    const ticket = crypto.randomBytes(24).toString('hex');
    const payload: GoogleTicketPayload = {
      user: this.toPublicUser(user),
      tokens,
    };
    await this.store.setEx(`pgastream:oauth_ticket:${ticket}`, OAUTH_TICKET_TTL_SECONDS, JSON.stringify(payload));

    return `${config.frontendUrl}/auth/google/callback?ticket=${ticket}`;
  }

  async exchangeGoogleTicket(ticket: string): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    const ticketKey = `pgastream:oauth_ticket:${ticket.trim()}`;
    const raw = await this.store.get(ticketKey);
    if (!raw) {
      throw new UnauthorizedError('Google sign-in ticket expired or invalid. Please try again.');
    }
    await this.store.del(ticketKey);
    return JSON.parse(raw) as GoogleTicketPayload;
  }

  async refreshTokens(refreshToken: string, signAccessToken: SignAccessTokenFn): Promise<AuthTokens> {
    const oldHash = this.hashRefreshToken(refreshToken.trim());
    const rtKey = `pgastream:rt:${oldHash}`;
    const raw = await this.store.get(rtKey);

    if (!raw) {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const record: RefreshTokenRecord = JSON.parse(raw);
    await this.store.del(rtKey); // Refresh token rotation

    const stillActive = await this.store.isDeviceActive(record.userId, record.deviceId);
    if (!stillActive) {
      throw new UnauthorizedError('Device session was revoked or evicted');
    }

    const user = await authRepository.findById(record.userId);
    if (!user) {
      throw new NotFoundError('User');
    }

    return this.issueSessionTokens(user, record.deviceId, signAccessToken);
  }

  async getMe(userId: string): Promise<{ user: PublicUser; activeDevices: string[] }> {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    const activeDevices = await this.store.listDevices(userId);
    return {
      user: this.toPublicUser(user),
      activeDevices,
    };
  }

  async createProfile(userId: string, body: CreateProfileBody): Promise<UserProfile> {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    if (user.profiles.length >= 5) {
      throw new BadRequestError('Maximum 5 profiles allowed per account');
    }

    const profile: UserProfile = {
      id: `prof_${crypto.randomBytes(6).toString('hex')}`,
      name: body.name.trim(),
      isKids: Boolean(body.isKids),
    };

    await authRepository.addProfile(userId, profile);
    return profile;
  }

  async setPassword(userId: string, body: SetPasswordBody): Promise<{ hasPassword: boolean }> {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    if (user.passwordHash) {
      throw new BadRequestError('Password is already set for this account.');
    }

    const passwordHash = await argon2.hash(body.password, ARGON2_OPTIONS);
    await authRepository.setPasswordHash(userId, passwordHash);
    return { hasPassword: true };
  }

  async resetPassword(body: ResetPasswordBody): Promise<{ email: string; hasPassword: boolean }> {
    const email = body.email.trim().toLowerCase();
    const otpKey = `pgastream:otp:${email}`;
    const otpRaw = await this.store.get(otpKey);

    if (!otpRaw) {
      throw new BadRequestError('OTP expired or not requested');
    }

    const record: OtpPayload = JSON.parse(otpRaw);
    await this.assertAndVerifyOtpRecord(otpKey, record, email, body.otp);

    const user = await authRepository.findByEmail(email);
    if (!user) {
      throw new NotFoundError('User');
    }

    const passwordHash = await argon2.hash(body.newPassword, ARGON2_OPTIONS);
    await authRepository.setPasswordHash(user.id, passwordHash);
    await this.store.del(`pgastream:rl:login:${email}`);

    return { email: user.email, hasPassword: true };
  }

  async logout(payload: JwtPayload): Promise<{ revokedDeviceId: string }> {
    const nowSec = Math.floor(Date.now() / 1000);
    const remainingTtl = payload.exp ? Math.max(1, payload.exp - nowSec) : 900;

    await this.store.setEx(`pgastream:bl:${payload.jti}`, remainingTtl, '1');
    await this.store.removeDevice(payload.userId, payload.deviceId);

    return { revokedDeviceId: payload.deviceId };
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    const revoked = await this.store.get(`pgastream:bl:${jti}`);
    return revoked !== null;
  }

  async isDeviceActive(userId: string, deviceId: string): Promise<boolean> {
    return this.store.isDeviceActive(userId, deviceId);
  }
}

export const authService = new AuthService();
