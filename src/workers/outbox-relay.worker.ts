import { dbClient } from '../core/database/db.client.js';
import { kafkaClient } from '../core/kafka/kafka.client.js';

const POLL_INTERVAL_MS = 1_000;
const BATCH_SIZE = 50;
const MAX_RELAY_ATTEMPTS = 10;

class OutboxRelayWorker {
  private timer: NodeJS.Timeout | null = null;
  private tickInFlight = false;
  private stopped = false;

  public start(): void {
    if (this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.tick();
    }, POLL_INTERVAL_MS);
    void this.tick();
    console.log('[OutboxRelay] Started polling every 1s');
  }

  public stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    console.log('[OutboxRelay] Stopped');
  }

  private async tick(): Promise<void> {
    if (this.tickInFlight || this.stopped) return;
    this.tickInFlight = true;

    try {
      const outbox = await dbClient.getOutboxCollection();
      if (!outbox) return;

      const now = new Date();
      const events = await outbox
        .find({ status: 'PENDING', nextRetryAt: { $lte: now } })
        .sort({ createdAt: 1, catalogVersion: 1 })
        .limit(BATCH_SIZE)
        .toArray();

      for (const event of events) {
        if (this.stopped) break;
        try {
          await kafkaClient.publishEvent(event.topic, event.partitionKey, event.payload);
          await outbox.updateOne(
            { eventId: event.eventId, status: 'PENDING' },
            { $set: { status: 'SENT', sentAt: new Date(), lastError: null } }
          );
        } catch (err: any) {
          const attempts = event.attempts + 1;
          const isDead = attempts >= MAX_RELAY_ATTEMPTS;
          const backoffMs = Math.min(60_000, 1_000 * 2 ** Math.min(attempts, 6));
          const errorMsg = err?.message || String(err);

          await outbox.updateOne(
            { eventId: event.eventId, status: 'PENDING' },
            {
              $set: {
                status: isDead ? 'DEAD' : 'PENDING',
                attempts,
                nextRetryAt: new Date(Date.now() + backoffMs),
                lastError: errorMsg,
              },
            }
          );

          if (isDead) {
            console.error(
              `[OutboxRelay] Event marked DEAD after ${attempts} attempts (eventId=${event.eventId}, topic=${event.topic}): ${errorMsg}`
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[OutboxRelay] Poll warning:', err?.message || err);
    } finally {
      this.tickInFlight = false;
    }
  }
}

export const outboxRelayWorker = new OutboxRelayWorker();
