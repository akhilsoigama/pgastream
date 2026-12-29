import { FastifyInstance } from 'fastify';
import { requireAdmin, requireAuth } from '../../shared/middleware/auth.guard.js';
import { authController } from '../auth/auth.controller.js';
import {
  loginSchema,
  logoutSchema,
  meSchema,
  refreshTokenSchema,
  sendOtpSchema,
  verifyOtpSchema,
} from '../auth/auth.schema.js';

export async function adminAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post('/login', { schema: { ...loginSchema, tags: ['Admin Auth'] } }, authController.adminLogin);
  app.post(
    '/send-otp',
    { schema: { ...sendOtpSchema, tags: ['Admin Auth'] } },
    authController.adminSendOtp
  );
  app.post(
    '/verify-otp',
    { schema: { ...verifyOtpSchema, tags: ['Admin Auth'] } },
    authController.adminVerifyOtp
  );
  app.post(
    '/refresh',
    { schema: { ...refreshTokenSchema, tags: ['Admin Auth'] } },
    authController.refresh
  );

  app.get(
    '/me',
    { schema: { ...meSchema, tags: ['Admin Auth'] }, preHandler: [requireAuth, requireAdmin] },
    authController.me
  );
  app.post(
    '/logout',
    { schema: { ...logoutSchema, tags: ['Admin Auth'] }, preHandler: [requireAuth, requireAdmin] },
    authController.logout
  );
}
