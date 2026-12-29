import { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';

export async function bootstrapHelmet(app: FastifyInstance): Promise<void> {
  await app.register(helmet, {
    contentSecurityPolicy: false, // Disabled for API-first architecture
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
}
