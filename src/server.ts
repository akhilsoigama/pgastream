import { buildApp } from './app.js';
import { config } from './config/env.js';

async function startServer() {
  try {
    const app = await buildApp();

    await app.listen({
      port: config.port,
      host: config.host,
    });

    // Graceful Shutdown on OS Signals (SIGTERM, SIGINT)
    const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
    for (const signal of signals) {
      process.on(signal, async () => {
        try {
          await app.close();
          process.exit(0);
        } catch (err) {
          console.error('❌ Error during graceful shutdown:', err);
          process.exit(1);
        }
      });
    }
  } catch (err) {
    console.error('❌ Fatal error during server startup:', err);
    process.exit(1);
  }
}

startServer();
