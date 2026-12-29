import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../../config/env.js';

export interface UploadedPartInfo {
  partNumber: number;
  eTag: string;
  size: number;
}

export interface StoredObjectSummary {
  key: string;
  size: number;
  lastModified: Date;
}

function buildS3Client(endpoint: string): S3Client {
  return new S3Client({
    endpoint,
    region: config.s3.region,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });
}

class S3StorageAdapter {
  private readonly internalClient = buildS3Client(config.s3.endpoint);
  private readonly publicClient = buildS3Client(config.s3.publicEndpoint);
  private readonly bucket = config.s3.bucket;
  private initialized = false;

  /**
   * Ensures bucket exists, configures browser CORS for direct multipart PUT,
   * and sets 1-day AbortIncompleteMultipartUpload lifecycle rule.
   */
  public async ensureMediaBucketReady(): Promise<void> {
    if (this.initialized) return;

    try {
      await this.internalClient.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.internalClient.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }

    try {
      await this.internalClient.send(
        new PutBucketPolicyCommand({
          Bucket: this.bucket,
          Policy: JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              {
                Sid: 'AllowReadHlsLivePosters',
                Effect: 'Allow',
                Principal: '*',
                Action: ['s3:GetObject'],
                Resource: [
                  `arn:aws:s3:::${this.bucket}/hls/*`,
                  `arn:aws:s3:::${this.bucket}/live/*`,
                  `arn:aws:s3:::${this.bucket}/posters/*`,
                ],
              },
            ],
          }),
        })
      );
    } catch (err: any) {
      console.warn('[Storage] Bucket policy warning (continuing):', err?.message || err);
    }

    try {
      await this.internalClient.send(
        new PutBucketLifecycleConfigurationCommand({
          Bucket: this.bucket,
          LifecycleConfiguration: {
            Rules: [
              {
                ID: 'abort-incomplete-multipart-1d',
                Status: 'Enabled',
                Filter: { Prefix: '' },
                AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
              },
            ],
          },
        })
      );
    } catch (err: any) {
      console.warn('[Storage] Lifecycle policy warning (continuing):', err?.message || err);
    }

    this.initialized = true;
  }

  public async createMultipartUpload(key: string, contentType: string): Promise<string> {
    await this.ensureMediaBucketReady();
    const res = await this.internalClient.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      })
    );
    if (!res.UploadId) {
      throw new Error('Failed to create multipart upload');
    }
    return res.UploadId;
  }

  public async getUploadPartPresignedUrl(
    key: string,
    uploadId: string,
    partNumber: number,
    expiresInSec = 900
  ): Promise<string> {
    const command = new UploadPartCommand({
      Bucket: this.bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    });
    return getSignedUrl(this.publicClient, command, { expiresIn: expiresInSec });
  }

  public async getPosterUploadPresignedUrl(
    key: string,
    contentType: string,
    expiresInSec = 300
  ): Promise<string> {
    await this.ensureMediaBucketReady();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.publicClient, command, { expiresIn: expiresInSec });
  }

  /**
   * Paginates ListParts (S3 returns max 1,000 parts per page) BEFORE CompleteMultipartUpload.
   */
  public async listAllUploadedParts(key: string, uploadId: string): Promise<UploadedPartInfo[]> {
    const parts: UploadedPartInfo[] = [];
    let partNumberMarker: string | undefined;

    do {
      const res = await this.internalClient.send(
        new ListPartsCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          PartNumberMarker: partNumberMarker,
          MaxParts: 1000,
        })
      );

      for (const part of res.Parts ?? []) {
        if (part.PartNumber !== undefined && part.ETag) {
          parts.push({
            partNumber: part.PartNumber,
            eTag: part.ETag,
            size: part.Size ?? 0,
          });
        }
      }

      partNumberMarker = res.IsTruncated ? res.NextPartNumberMarker : undefined;
    } while (partNumberMarker !== undefined);

    return parts.sort((a, b) => a.partNumber - b.partNumber);
  }

  public async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: UploadedPartInfo[]
  ): Promise<void> {
    await this.internalClient.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.eTag })),
        },
      })
    );
  }

  public async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    await this.internalClient.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
      })
    );
  }

  public async headObject(
    key: string
  ): Promise<{ contentLength: number; lastModified?: Date; eTag?: string } | null> {
    try {
      const res = await this.internalClient.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key })
      );
      return {
        contentLength: res.ContentLength ?? 0,
        lastModified: res.LastModified,
        eTag: res.ETag,
      };
    } catch (err: any) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') {
        return null;
      }
      throw err;
    }
  }

  public async getObjectText(key: string): Promise<string | null> {
    try {
      const res = await this.internalClient.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key })
      );
      if (!res.Body) return null;
      return await res.Body.transformToString('utf-8');
    } catch (err: any) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NoSuchKey') {
        return null;
      }
      throw err;
    }
  }

  public async putObjectBuffer(
    key: string,
    body: Buffer | string,
    contentType: string,
    cacheControl?: string
  ): Promise<void> {
    await this.ensureMediaBucketReady();
    await this.internalClient.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: cacheControl,
      })
    );
  }

  public async downloadObjectToFile(key: string, localPath: string): Promise<void> {
    const res = await this.internalClient.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key })
    );
    if (!res.Body) {
      throw new Error(`Object body empty for key: ${key}`);
    }
    await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
    await pipeline(res.Body as Readable, fs.createWriteStream(localPath));
  }

  public async listObjectsByPrefix(prefix: string): Promise<StoredObjectSummary[]> {
    const objects: StoredObjectSummary[] = [];
    let continuationToken: string | undefined;

    do {
      const res = await this.internalClient.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );

      for (const item of res.Contents ?? []) {
        if (item.Key && item.LastModified) {
          objects.push({
            key: item.Key,
            size: item.Size ?? 0,
            lastModified: item.LastModified,
          });
        }
      }

      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);

    return objects;
  }

  public async deleteObjects(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      await this.internalClient.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        })
      );
    }
  }
}

export const s3Storage = new S3StorageAdapter();
