import fs from 'node:fs';
import dotenv from 'dotenv';
dotenv.config();

function isRunningInsideDocker(): boolean {
  return fs.existsSync('/.dockerenv') || process.env.DOCKER_CONTAINER === 'true';
}

function resolveServiceHost(configuredHost: string): string {
  const host = configuredHost.trim();
  if (
    !isRunningInsideDocker() &&
    (host === 'redis' || host === 'mongodb' || host === 'mongo' || host === 'minio' || host === 'kafka')
  ) {
    return '127.0.0.1';
  }
  return host;
}

function resolveMongoUri(rawUri: string): string {
  if (isRunningInsideDocker()) return rawUri;
  const hostUri = rawUri.replace(/\/\/(mongodb|mongo):/i, '//127.0.0.1:');
  if (hostUri.includes('directConnection=')) return hostUri;
  return hostUri.includes('?') ? `${hostUri}&directConnection=true` : `${hostUri}?directConnection=true`;
}

function parseCsvList(value?: string): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function resolveKafkaBrokers(rawBrokers?: string): string[] {
  if (!rawBrokers) {
    return [isRunningInsideDocker() ? 'kafka:9092' : '127.0.0.1:19092'];
  }
  return rawBrokers
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => (!isRunningInsideDocker() ? b.replace(/^kafka:9092$/i, '127.0.0.1:19092') : b));
}

function resolveHttpEndpoint(rawUrl: string, dockerHost: string): string {
  if (isRunningInsideDocker()) return rawUrl;
  return rawUrl.replace(new RegExp(`//${dockerHost}:`, 'i'), '//127.0.0.1:');
}

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  port: number;
  host: string;
  frontendUrl: string;
  adminEmails: string[];
  mongo: {
    uri: string;
    dbName: string;
  };
  redis: {
    host: string;
    port: number;
    password?: string;
  };
  elasticsearch: {
    enabled: boolean;
    node: string;
  };
  kafka: {
    clientId: string;
    brokers: string[];
  };
  s3: {
    endpoint: string;
    publicEndpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
  };
  streaming: {
    mediaBaseUrl: string;
    secureLinkSecret: string;
    signedUrlTtlSeconds: number;
    internalIngestSecret: string;
    ffmpegPath: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
    refreshExpiresIn: string;
  };
  smtp: {
    host?: string;
    port: number;
    user?: string;
    pass?: string;
    from: string;
  };
  google: {
    clientId?: string;
    clientSecret?: string;
    redirectUri: string;
  };
}

const port = Number(process.env.PORT) || 3000;

export const config: AppConfig = {
  env: (process.env.NODE_ENV as 'development' | 'production' | 'test') || 'development',
  port,
  host: process.env.HOST || '0.0.0.0',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3001',
  adminEmails: parseCsvList(process.env.ADMIN_EMAILS),
  mongo: {
    uri: resolveMongoUri(
      process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pgastream?replicaSet=rs0'
    ),
    dbName: process.env.MONGO_DB_NAME || 'pgastream',
  },
  redis: {
    host: resolveServiceHost(process.env.REDIS_HOST || '127.0.0.1'),
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },
  elasticsearch: {
    enabled: process.env.ES_ENABLED !== 'false',
    node: resolveHttpEndpoint(
      process.env.ELASTICSEARCH_NODE || 'http://127.0.0.1:9200',
      'elasticsearch'
    ),
  },
  kafka: {
    clientId: process.env.KAFKA_CLIENT_ID || 'pgastream',
    brokers: resolveKafkaBrokers(process.env.KAFKA_BROKERS),
  },
  s3: {
    endpoint: resolveHttpEndpoint(process.env.S3_ENDPOINT || 'http://127.0.0.1:9000', 'minio'),
    publicEndpoint: process.env.S3_PUBLIC_ENDPOINT || 'http://127.0.0.1:9000',
    region: process.env.S3_REGION || 'us-east-1',
    bucket: process.env.S3_BUCKET || 'pgastream-media',
    accessKeyId: process.env.S3_ACCESS_KEY || 'pgastream',
    secretAccessKey: process.env.S3_SECRET_KEY || 'pgastream_secret',
  },
  streaming: {
    mediaBaseUrl: process.env.MEDIA_BASE_URL || 'http://localhost/media',
    secureLinkSecret: process.env.STREAM_SIGNING_SECRET || 'pgastream-dev-stream-secret',
    signedUrlTtlSeconds: Number(process.env.STREAM_SIGNED_TTL_SEC) || 900,
    internalIngestSecret:
      process.env.INTERNAL_INGEST_SECRET || 'pgastream-dev-internal-ingest-secret',
    ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'super-secret-system-design-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  smtp: {
    host: process.env.SMTP_HOST || undefined,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASS || undefined,
    from: process.env.SMTP_FROM || 'no-reply@pgastream.local',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || undefined,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/api/v1/auth/google/callback`,
  },
};
