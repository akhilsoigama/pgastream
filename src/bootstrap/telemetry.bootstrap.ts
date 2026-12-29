import { FastifyInstance } from 'fastify';

export async function bootstrapTelemetry(app: FastifyInstance): Promise<void> {
  // Liveness & Readiness health probe
  app.get(
    '/health',
    {
      schema: {
        description: 'Liveness & readiness health check probe',
        tags: ['System'],
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'UP' },
              timestamp: { type: 'string', format: 'date-time' },
              uptimeSeconds: { type: 'number', example: 120 },
            },
          },
        },
      },
    },
    async () => {
      return {
        status: 'UP',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      };
    }
  );
}
