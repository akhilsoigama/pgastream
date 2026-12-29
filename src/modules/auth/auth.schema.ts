import { FastifySchema } from 'fastify';

const userProfileSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    isKids: { type: 'boolean' },
  },
};

const publicUserSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    email: { type: 'string' },
    authProvider: { type: 'string', enum: ['local', 'google'] },
    role: { type: 'string', enum: ['USER', 'ADMIN'] },
    hasPassword: { type: 'boolean' },
    plan: { type: 'string', enum: ['FREE', 'VIP', 'PREMIUM'] },
    isVerified: { type: 'boolean' },
    activeProfileId: { type: 'string' },
    profiles: { type: 'array', items: userProfileSchema },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
};

const tokensSchema = {
  type: 'object',
  properties: {
    accessToken: { type: 'string' },
    refreshToken: { type: 'string' },
    expiresIn: { type: 'string' },
    deviceId: { type: 'string' },
  },
};

export const registerSchema: FastifySchema = {
  description: 'Stage pending signup in Redis (Argon2id + 5m TTL) and send verification OTP before writing to MongoDB',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string', minLength: 8, maxLength: 128 },
      name: { type: 'string', minLength: 2, maxLength: 50 },
    },
  },
  response: {
    201: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            email: { type: 'string' },
            pendingVerification: { type: 'boolean' },
            expiresInSeconds: { type: 'number' },
            otpPreview: { type: 'string', nullable: true },
          },
        },
      },
    },
  },
};

export const sendOtpSchema: FastifySchema = {
  description: 'Generate 6-digit OTP in Redis (5 min TTL) and send via Nodemailer',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['email'],
    properties: {
      email: { type: 'string', format: 'email' },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            expiresInSeconds: { type: 'number' },
            otpPreview: { type: 'string', nullable: true },
          },
        },
      },
    },
  },
};

export const verifyOtpSchema: FastifySchema = {
  description: 'Verify 6-digit OTP (max 5 attempts), activate account, enforce device limit, and issue tokens',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['email', 'otp'],
    properties: {
      email: { type: 'string', format: 'email' },
      otp: { type: 'string', minLength: 6, maxLength: 6 },
      deviceId: { type: 'string', minLength: 3, maxLength: 64 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            user: publicUserSchema,
            tokens: tokensSchema,
          },
        },
      },
    },
  },
};


export const loginSchema: FastifySchema = {
  description: 'Verify email and password via Argon2id, then send mandatory 6-digit login OTP',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string', minLength: 8, maxLength: 128 },
      deviceId: { type: 'string', minLength: 3, maxLength: 64 },
      requireOtp: { type: 'boolean', default: true },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            user: publicUserSchema,
            tokens: tokensSchema,
            otpRequired: { type: 'boolean' },
            otpPreview: { type: 'string', nullable: true },
          },
        },
      },
    },
  },
};

export const refreshTokenSchema: FastifySchema = {
  description: 'Issue a new Access Token using a valid Redis-backed Refresh Token',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string', minLength: 16 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: tokensSchema,
      },
    },
  },
};

export const meSchema: FastifySchema = {
  description: 'Get authenticated user profile and active devices',
  tags: ['Auth'],
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            user: publicUserSchema,
            activeDevices: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
  },
};

export const logoutSchema: FastifySchema = {
  description: 'Revoke current Access Token (Redis jti blacklist) and remove current device session',
  tags: ['Auth'],
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            revokedDeviceId: { type: 'string' },
          },
        },
      },
    },
  },
};

export const createProfileSchema: FastifySchema = {
  description: 'Add a secondary profile (e.g., Kids profile) to the authenticated account',
  tags: ['Auth'],
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['name'],
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 30 },
      isKids: { type: 'boolean', default: false },
    },
  },
  response: {
    201: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: userProfileSchema,
      },
    },
  },
};

export const googleStartSchema: FastifySchema = {
  description: 'Redirect user to Google OAuth 2.0 consent screen with Redis CSRF state',
  tags: ['Auth'],
};

export const googleCallbackSchema: FastifySchema = {
  description: 'Handle Google OAuth callback, enforce strict email provider isolation, and issue one-time exchange ticket',
  tags: ['Auth'],
  querystring: {
    type: 'object',
    properties: {
      code: { type: 'string' },
      state: { type: 'string' },
      error: { type: 'string' },
    },
  },
};

export const googleExchangeSchema: FastifySchema = {
  description: 'Exchange one-time Google OAuth Redis ticket for JWT Access + Refresh tokens',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['ticket'],
    properties: {
      ticket: { type: 'string', minLength: 16 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            user: publicUserSchema,
            tokens: tokensSchema,
          },
        },
      },
    },
  },
};

export const setPasswordSchema: FastifySchema = {
  description: 'Set an Argon2id password on an authenticated Google account to enable Email + Password login',
  tags: ['Auth'],
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['password'],
    properties: {
      password: { type: 'string', minLength: 8, maxLength: 128 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            hasPassword: { type: 'boolean' },
          },
        },
      },
    },
  },
};

export const resetPasswordSchema: FastifySchema = {
  description: 'Verify 6-digit Email OTP and set a new Argon2id password for manual login',
  tags: ['Auth'],
  body: {
    type: 'object',
    required: ['email', 'otp', 'newPassword'],
    properties: {
      email: { type: 'string', format: 'email' },
      otp: { type: 'string', minLength: 6, maxLength: 6 },
      newPassword: { type: 'string', minLength: 8, maxLength: 128 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            email: { type: 'string' },
            hasPassword: { type: 'boolean' },
          },
        },
      },
    },
  },
};
