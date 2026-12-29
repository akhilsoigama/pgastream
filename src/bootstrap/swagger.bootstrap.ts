import { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

export async function bootstrapSwagger(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'PgaStream Backend API',
        description: 'PgaStream - Scalable OTT & Live Streaming System (Fastify, Redis, MongoDB, Elasticsearch, Nginx)',
        version: '1.0.0',
      },
      servers: [
        {
          url: '/',
          description: 'Current Environment (Relative)',
        },
      ],
      tags: [
        { name: 'System', description: 'System health & diagnostic endpoints' },
        { name: 'Auth', description: 'Registration, Argon2id login, Email OTP & Device sessions' },
        { name: 'Admin Auth', description: 'Admin Studio RBAC authentication & session endpoints' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });

  // 2. Register Interactive Swagger UI Dashboard
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
    staticCSP: true,
  });
}

