import { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';

export async function bootstrapCors(app: FastifyInstance): Promise<void> {
  await app.register(cors, {
    origin: true, // Allow frontend during local development; restrict in production via env
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });
}
