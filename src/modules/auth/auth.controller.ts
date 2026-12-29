import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../../config/env.js';
import { authService } from './auth.service.js';
import {
  CreateProfileBody,
  GoogleCallbackQuery,
  GoogleExchangeBody,
  JwtPayload,
  LoginBody,
  RefreshTokenBody,
  RegisterBody,
  ResetPasswordBody,
  SendOtpBody,
  SetPasswordBody,
  VerifyOtpBody,
} from './auth.types.js';
import { successResponse } from '../../shared/utils/response.util.js';
import { UnauthorizedError } from '../../shared/errors/appError.js';

export class AuthController {
  private signToken(request: FastifyRequest) {
    return (payload: JwtPayload) => request.server.jwt.sign(payload);
  }

  register = async (request: FastifyRequest<{ Body: RegisterBody }>, reply: FastifyReply) => {
    const result = await authService.register(request.body);
    return reply
      .status(201)
      .send(successResponse(result, 'OTP sent. Verify your email within 5 minutes to complete signup.'));
  };

  sendOtp = async (request: FastifyRequest<{ Body: SendOtpBody }>, reply: FastifyReply) => {
    const result = await authService.sendOtp(request.body.email);
    return reply.status(200).send(successResponse(result, 'Verification OTP sent to your email.'));
  };

  verifyOtp = async (request: FastifyRequest<{ Body: VerifyOtpBody }>, reply: FastifyReply) => {
    const result = await authService.verifyOtp(request.body, this.signToken(request));
    return reply.status(200).send(successResponse(result, 'Email verified and session started.'));
  };

  login = async (request: FastifyRequest<{ Body: LoginBody }>, reply: FastifyReply) => {
    const result = await authService.login(request.body, this.signToken(request));
    const message = result.otpRequired
      ? 'Password verified. Enter the 6-digit OTP sent to your email.'
      : 'Login successful.';
    return reply.status(200).send(successResponse(result, message));
  };

  googleStart = async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const authUrl = await authService.startGoogleAuth();
      return reply.redirect(authUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Google Sign-In.';
      return reply.redirect(`${config.frontendUrl}/login?error=${encodeURIComponent(msg)}`);
    }
  };

  googleCallback = async (
    request: FastifyRequest<{ Querystring: GoogleCallbackQuery }>,
    reply: FastifyReply
  ) => {
    const redirectUrl = await authService.handleGoogleCallback(request.query, this.signToken(request));
    return reply.redirect(redirectUrl);
  };

  googleExchange = async (
    request: FastifyRequest<{ Body: GoogleExchangeBody }>,
    reply: FastifyReply
  ) => {
    const result = await authService.exchangeGoogleTicket(request.body.ticket);
    return reply.status(200).send(successResponse(result, 'Google sign-in verified and session started.'));
  };

  refresh = async (request: FastifyRequest<{ Body: RefreshTokenBody }>, reply: FastifyReply) => {
    const tokens = await authService.refreshTokens(request.body.refreshToken, this.signToken(request));
    return reply.status(200).send(successResponse(tokens, 'Access token refreshed.'));
  };

  me = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.authUser) throw new UnauthorizedError();
    const result = await authService.getMe(request.authUser.userId);
    return reply.status(200).send(successResponse(result));
  };

  createProfile = async (request: FastifyRequest<{ Body: CreateProfileBody }>, reply: FastifyReply) => {
    if (!request.authUser) throw new UnauthorizedError();
    const profile = await authService.createProfile(request.authUser.userId, request.body);
    return reply.status(201).send(successResponse(profile, 'Profile created successfully.'));
  };

  logout = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.authUser) throw new UnauthorizedError();
    const result = await authService.logout(request.authUser);
    return reply.status(200).send(successResponse(result, 'Logged out cleanly.'));
  };

  setPassword = async (
    request: FastifyRequest<{ Body: SetPasswordBody }>,
    reply: FastifyReply
  ) => {
    if (!request.authUser) throw new UnauthorizedError();
    const result = await authService.setPassword(request.authUser.userId, request.body);
    return reply
      .status(200)
      .send(successResponse(result, 'Password saved! You can now sign in with Email & Password too.'));
  };

  resetPassword = async (
    request: FastifyRequest<{ Body: ResetPasswordBody }>,
    reply: FastifyReply
  ) => {
    const result = await authService.resetPassword(request.body);
    return reply
      .status(200)
      .send(successResponse(result, 'Password updated! You can now sign in with your password.'));
  };

  adminSendOtp = async (request: FastifyRequest<{ Body: SendOtpBody }>, reply: FastifyReply) => {
    const result = await authService.sendAdminOtp(request.body.email);
    return reply.status(200).send(successResponse(result, 'Admin verification OTP sent to your email.'));
  };

  adminVerifyOtp = async (request: FastifyRequest<{ Body: VerifyOtpBody }>, reply: FastifyReply) => {
    const result = await authService.verifyAdminOtp(request.body, this.signToken(request));
    return reply.status(200).send(successResponse(result, 'Admin verified and Studio session started.'));
  };

  adminLogin = async (request: FastifyRequest<{ Body: LoginBody }>, reply: FastifyReply) => {
    const result = await authService.loginAdmin(request.body, this.signToken(request));
    const message = result.otpRequired
      ? 'Admin credentials verified. Enter the 6-digit OTP sent to your email.'
      : 'Admin login successful.';
    return reply.status(200).send(successResponse(result, message));
  };
}

export const authController = new AuthController();
