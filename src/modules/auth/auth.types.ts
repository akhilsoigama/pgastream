export type SubscriptionPlan = 'FREE' | 'VIP' | 'PREMIUM';
export type AuthProvider = 'local' | 'google';
export type UserRole = 'USER' | 'ADMIN';

export interface UserProfile {
  id: string;
  name: string;
  isKids: boolean;
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash?: string;
  authProvider: AuthProvider;
  googleId?: string;
  role?: UserRole;
  plan: SubscriptionPlan;
  isVerified: boolean;
  profiles: UserProfile[];
  activeProfileId: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserRecord, 'passwordHash' | 'role'> & {
  role: UserRole;
  hasPassword: boolean;
};

export interface JwtPayload {
  userId: string;
  email: string;
  role: UserRole;
  profileId: string;
  plan: SubscriptionPlan;
  deviceId: string;
  jti: string;
  type: 'access';
  iat?: number;
  exp?: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  deviceId: string;
}

export interface RegisterBody {
  email: string;
  password: string;
  name?: string;
}

export interface SendOtpBody {
  email: string;
}

export interface VerifyOtpBody {
  email: string;
  otp: string;
  deviceId?: string;
}

export interface LoginBody {
  email: string;
  password: string;
  deviceId?: string;
  requireOtp?: boolean;
}

export interface RefreshTokenBody {
  refreshToken: string;
}

export interface CreateProfileBody {
  name: string;
  isKids?: boolean;
}

export interface GoogleCallbackQuery {
  code?: string;
  state?: string;
  error?: string;
}

export interface GoogleExchangeBody {
  ticket: string;
}

export interface SetPasswordBody {
  password: string;
}

export interface ResetPasswordBody {
  email: string;
  otp: string;
  newPassword: string;
}
