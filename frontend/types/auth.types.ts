export type UserRole = "USER" | "ADMIN";
export type SubscriptionPlan = "FREE" | "VIP" | "PREMIUM";
export type AuthProvider = "local" | "google";

export interface UserProfile {
  id: string;
  name: string;
  isKids: boolean;
}

export interface SessionUser {
  id: string;
  email: string;
  authProvider: AuthProvider;
  role: UserRole;
  hasPassword: boolean;
  plan: SubscriptionPlan;
  isVerified: boolean;
  activeProfileId: string;
  profiles: UserProfile[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUser {
  id: string;
  email: string;
  role: "ADMIN";
  plan: SubscriptionPlan;
  activeDevices: string[];
}
