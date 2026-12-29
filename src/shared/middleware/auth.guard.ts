import { FastifyRequest, RouteGenericInterface } from 'fastify';
import { config } from '../../config/env.js';
import { authService } from '../../modules/auth/auth.service.js';
import { JwtPayload, SubscriptionPlan } from '../../modules/auth/auth.types.js';
import { AppError, UnauthorizedError } from '../errors/appError.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: JwtPayload;
  }
}

export async function requireAuth<T extends RouteGenericInterface>(request: FastifyRequest<T>): Promise<void> {
  let payload: JwtPayload;
  try {
    payload = await request.jwtVerify<JwtPayload>();
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  if (payload.type !== 'access' || !payload.jti || !payload.deviceId) {
    throw new UnauthorizedError('Malformed access token');
  }

  const [revoked, activeDevice] = await Promise.all([
    authService.isTokenRevoked(payload.jti),
    authService.isDeviceActive(payload.userId, payload.deviceId),
  ]);

  if (revoked) {
    throw new UnauthorizedError('Access token has been logged out');
  }

  if (!activeDevice) {
    throw new UnauthorizedError('Device session expired or evicted by another login');
  }

  request.authUser = payload;
}

export function requirePlan(allowedPlans: SubscriptionPlan[]) {
  return async <T extends RouteGenericInterface>(request: FastifyRequest<T>): Promise<void> => {
    if (!request.authUser) {
      throw new UnauthorizedError();
    }
    if (!allowedPlans.includes(request.authUser.plan)) {
      throw new AppError(`Requires ${allowedPlans.join(' or ')} subscription plan`, 403);
    }
  };
}

/**
 * RBAC guard ensuring only authenticated ADMIN principals can access Studio/Catalog management routes.
 */
export async function requireAdmin<T extends RouteGenericInterface>(
  request: FastifyRequest<T>
): Promise<void> {
  if (!request.authUser) {
    throw new UnauthorizedError();
  }

  const email = request.authUser.email.trim().toLowerCase();
  const isAdmin = request.authUser.role === 'ADMIN' || config.adminEmails.includes(email);
  if (!isAdmin) {
    throw new AppError('Admin role required for this endpoint', 403);
  }
}
