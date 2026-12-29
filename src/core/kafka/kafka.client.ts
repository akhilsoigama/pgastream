import { Consumer, Kafka, Producer, logLevel } from 'kafkajs';
import { config } from '../../config/env.js';
import type { OutboxTopic } from '../../modules/catalog/catalog.types.js';

export const KAFKA_TOPICS: readonly OutboxTopic[] = [
  'catalog.video.uploaded',
  'catalog.video.ready',
  'catalog.content.updated',
  'catalog.dlq',
] as const;

const RETENTION_48H_MS = String(48 * 60 * 60 * 1000);

class KafkaClientManager {
  private readonly kafka = new Kafka({
    clientId: config.kafka.clientId,
    brokers: config.kafka.brokers,
    logLevel: logLevel.WARN,
    retry: {
      initialRetryTime: 300,
      retries: 5,
    },
  });

  private producer: Producer | null = null;
  private topicsEnsured = false;

  public async ensureKafkaTopics(): Promise<void> {
    if (this.topicsEnsured) return;
    const admin = this.kafka.admin();
    await admin.connect();
    try {
      const existing = await admin.listTopics();
      const missing = KAFKA_TOPICS.filter((topic) => !existing.includes(topic));
      if (missing.length > 0) {
        await admin.createTopics({
          waitForLeaders: true,
          topics: missing.map((topic) => ({
            topic,
            numPartitions: 3,
            replicationFactor: 1,
            configEntries: [{ name: 'retention.ms', value: RETENTION_48H_MS }],
          })),
        });
      }
      this.topicsEnsured = true;
    } finally {
      await admin.disconnect().catch(() => undefined);
    }
  }

  public async getProducer(): Promise<Producer> {
    if (!this.producer) {
      const producer = this.kafka.producer({ allowAutoTopicCreation: false });
      await producer.connect();
      this.producer = producer;
    }
    return this.producer;
  }

  public async publishEvent(
    topic: OutboxTopic,
    partitionKey: string,
    payload: unknown
  ): Promise<void> {
    await this.ensureKafkaTopics();
    const producer = await this.getProducer();
    await producer.send({
      topic,
      acks: -1,
      messages: [
        {
          key: partitionKey,
          value: JSON.stringify(payload),
        },
      ],
    });
  }

  public createConsumer(groupId: string): Consumer {
    return this.kafka.consumer({
      groupId,
      allowAutoTopicCreation: false,
    });
  }

  public async disconnect(): Promise<void> {
    if (this.producer) {
      await this.producer.disconnect().catch(() => undefined);
      this.producer = null;
    }
  }
}

export const kafkaClient = new KafkaClientManager();
