import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../shared/middleware/auth.guard.js';
import { authController } from './auth.controller.js';
import { CreateProfileBody } from './auth.types.js';
import {
  createProfileSchema,
  googleCallbackSchema,
  googleExchangeSchema,
  googleStartSchema,
  loginSchema,
  logoutSchema,
  meSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  sendOtpSchema,
  setPasswordSchema,
  verifyOtpSchema,
} from './auth.schema.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/register', { schema: registerSchema }, authController.register);
  app.post('/send-otp', { schema: sendOtpSchema }, authController.sendOtp);
  app.post('/verify-otp', { schema: verifyOtpSchema }, authController.verifyOtp);
  app.post('/login', { schema: loginSchema }, authController.login);
  app.get('/google', { schema: googleStartSchema }, authController.googleStart);
  app.get('/google/callback', { schema: googleCallbackSchema }, authController.googleCallback);
  app.post('/google/exchange', { schema: googleExchangeSchema }, authController.googleExchange);
  app.post('/reset-password', { schema: resetPasswordSchema }, authController.resetPassword);
  app.post('/refresh', { schema: refreshTokenSchema }, authController.refresh);

  // Protected OTT session routes
  app.get('/me', { schema: meSchema, preHandler: [requireAuth] }, authController.me);
  app.post<{ Body: CreateProfileBody }>(
    '/profiles',
    { schema: createProfileSchema, preHandler: [requireAuth] },
    authController.createProfile
  );
  app.post('/set-password', { schema: setPasswordSchema, preHandler: [requireAuth] }, authController.setPassword);
  app.post('/logout', { schema: logoutSchema, preHandler: [requireAuth] }, authController.logout);
}
