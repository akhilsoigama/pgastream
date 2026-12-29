import { FastifyInstance } from 'fastify';

export async function bootstrapLogger(app: FastifyInstance): Promise<void> {
  // Fastify uses Pino logger under the hood for fast JSON structured logging
  app.addHook('onRequest', async (request) => {
    request.log.info({ method: request.method, url: request.url }, 'Incoming Request');
  });

  app.addHook('onResponse', async (request, reply) => {
    request.log.info(
      { method: request.method, url: request.url, statusCode: reply.statusCode, responseTime: reply.elapsedTime },
      'Request Completed'
    );
  });
}
