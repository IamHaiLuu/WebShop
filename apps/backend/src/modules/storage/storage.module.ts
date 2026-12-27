import { Global, Injectable, Logger, Module } from '@nestjs/common';
import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import { loadAppEnv } from '../../config/env.config';

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface UploadObjectParams {
    bucket: string;
    key: string;
    body: Buffer;
    contentType: string;
    metadata?: Record<string, string>;
}

export interface DownloadedObject {
    buffer: Buffer;
    contentType: string;
    contentLength: number;
    etag?: string;
}

export interface ObjectMetadata {
    contentType: string;
    contentLength: number;
    lastModified?: Date;
    etag?: string;
}

export interface StorageProvider {
    upload(params: UploadObjectParams): Promise<{ bucket: string; key: string; etag?: string }>;
    download(bucket: string, key: string): Promise<DownloadedObject>;
    delete(bucket: string, key: string): Promise<void>;
    exists(bucket: string, key: string): Promise<boolean>;
    getMetadata(bucket: string, key: string): Promise<ObjectMetadata | null>;
    getPresignedUrl(bucket: string, key: string, expiresInSeconds?: number): Promise<string>;
    isHealthy(): Promise<boolean>;
}

async function streamToBuffer(body: unknown): Promise<Buffer> {
    if (Buffer.isBuffer(body)) return body;
    if (body instanceof Uint8Array) return Buffer.from(body);
    if (
        body &&
        typeof (body as { transformToByteArray?: () => Promise<Uint8Array> })
            .transformToByteArray === 'function'
    ) {
        const arr = await (
            body as { transformToByteArray: () => Promise<Uint8Array> }
        ).transformToByteArray();
        return Buffer.from(arr);
    }
    if (body instanceof Readable) {
        const chunks: Buffer[] = [];
        for await (const chunk of body) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
        }
        return Buffer.concat(chunks);
    }
    throw new Error('Unsupported S3 response body stream type');
}

@Injectable()
export class GarageStorageProvider implements StorageProvider {
    private readonly logger = new Logger(GarageStorageProvider.name);
    private readonly client: S3Client;
    private readonly healthCheckBucket: string;

    constructor() {
        const env = loadAppEnv();
        this.healthCheckBucket = env.S3_BUCKET_PRODUCTS;
        this.client = new S3Client({
            endpoint: env.S3_ENDPOINT,
            region: env.S3_REGION,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
            credentials: {
                accessKeyId: env.S3_ACCESS_KEY,
                secretAccessKey: env.S3_SECRET_KEY,
            },
        });
    }

    async upload(
        params: UploadObjectParams,
    ): Promise<{ bucket: string; key: string; etag?: string }> {
        const res = await this.client.send(
            new PutObjectCommand({
                Bucket: params.bucket,
                Key: params.key,
                Body: params.body,
                ContentType: params.contentType,
                Metadata: params.metadata,
            }),
        );
        return {
            bucket: params.bucket,
            key: params.key,
            etag: res.ETag?.replace(/"/g, ''),
        };
    }

    async download(bucket: string, key: string): Promise<DownloadedObject> {
        const res = await this.client.send(
            new GetObjectCommand({
                Bucket: bucket,
                Key: key,
            }),
        );
        const buffer = await streamToBuffer(res.Body);
        return {
            buffer,
            contentType: res.ContentType ?? 'application/octet-stream',
            contentLength: res.ContentLength ?? buffer.length,
            etag: res.ETag?.replace(/"/g, ''),
        };
    }

    async delete(bucket: string, key: string): Promise<void> {
        await this.client.send(
            new DeleteObjectCommand({
                Bucket: bucket,
                Key: key,
            }),
        );
    }

    async exists(bucket: string, key: string): Promise<boolean> {
        const meta = await this.getMetadata(bucket, key);
        return meta !== null;
    }

    async getMetadata(bucket: string, key: string): Promise<ObjectMetadata | null> {
        try {
            const res = await this.client.send(
                new HeadObjectCommand({
                    Bucket: bucket,
                    Key: key,
                }),
            );
            return {
                contentType: res.ContentType ?? 'application/octet-stream',
                contentLength: res.ContentLength ?? 0,
                lastModified: res.LastModified,
                etag: res.ETag?.replace(/"/g, ''),
            };
        } catch {
            return null;
        }
    }

    async getPresignedUrl(bucket: string, key: string, expiresInSeconds = 300): Promise<string> {
        const command = new GetObjectCommand({ Bucket: bucket, Key: key });
        return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
    }

    async isHealthy(): Promise<boolean> {
        try {
            await this.client.send(new HeadBucketCommand({ Bucket: this.healthCheckBucket }));
            return true;
        } catch (err) {
            this.logger.warn(`Garage healthcheck warning: ${(err as Error).message}`);
            return false;
        }
    }
}

@Global()
@Module({
    providers: [
        GarageStorageProvider,
        {
            provide: STORAGE_PROVIDER,
            useExisting: GarageStorageProvider,
        },
    ],
    exports: [STORAGE_PROVIDER, GarageStorageProvider],
})
export class StorageModule {}
