/**
 * Garage S3 Consistent Object & Metadata Export / Import Helper
 * Runs either inside `webshop-backend` container (over isolated `data-network`)
 * or on host during local development.
 *
 * Usage:
 *   node s3-archive-helper.mjs export /tmp/garage-export
 *   node s3-archive-helper.mjs import /tmp/garage-export
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
    S3Client,
    ListObjectsV2Command,
    GetObjectCommand,
    PutObjectCommand,
    HeadBucketCommand,
} from '@aws-sdk/client-s3';

const mode = process.argv[2];
const targetDir = process.argv[3];

if (!mode || !['export', 'import'].includes(mode) || !targetDir) {
    console.error('Usage: node s3-archive-helper.mjs <export|import> <directory>');
    process.exit(1);
}

const endpoint = process.env.S3_ENDPOINT || 'http://127.0.0.1:3900';
const region = process.env.S3_REGION || 'garage';
const accessKeyId = process.env.S3_ACCESS_KEY;
const secretAccessKey = process.env.S3_SECRET_KEY;

if (!accessKeyId || !secretAccessKey) {
    console.error('Missing S3_ACCESS_KEY or S3_SECRET_KEY environment variables.');
    process.exit(1);
}

const buckets = [
    process.env.S3_BUCKET_PRODUCTS || 'product-images',
    process.env.S3_BUCKET_CATEGORIES || 'category-images',
    process.env.S3_BUCKET_AVATARS || 'user-avatars',
    process.env.S3_BUCKET_DOCUMENTS || 'documents',
];

const s3 = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
});

async function streamToBuffer(body) {
    const chunks = [];
    for await (const chunk of body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
}

async function exportBuckets(outDir) {
    await fs.mkdir(path.join(outDir, 'objects'), { recursive: true });
    const manifest = {
        exportedAt: new Date().toISOString(),
        s3Region: region,
        buckets: [],
        totalObjects: 0,
        totalBytes: 0,
        objects: [],
    };

    for (const bucket of buckets) {
        try {
            await s3.send(new HeadBucketCommand({ Bucket: bucket }));
        } catch {
            continue;
        }
        manifest.buckets.push(bucket);

        let continuationToken = undefined;
        do {
            const listRes = await s3.send(
                new ListObjectsV2Command({
                    Bucket: bucket,
                    ContinuationToken: continuationToken,
                }),
            );
            const contents = listRes.Contents || [];
            for (const item of contents) {
                if (!item.Key) continue;
                const getRes = await s3.send(
                    new GetObjectCommand({ Bucket: bucket, Key: item.Key }),
                );
                const buf = await streamToBuffer(getRes.Body);
                const sha256 = createHash('sha256').update(buf).digest('hex');

                const safeRelPath = path.join('objects', bucket, ...item.Key.split('/'));
                const fullFilePath = path.join(outDir, safeRelPath);
                await fs.mkdir(path.dirname(fullFilePath), { recursive: true });
                await fs.writeFile(fullFilePath, buf);

                manifest.objects.push({
                    bucket,
                    key: item.Key,
                    size: buf.length,
                    contentType: getRes.ContentType || 'application/octet-stream',
                    sha256,
                    relativePath: safeRelPath.replace(/\\/g, '/'),
                });
                manifest.totalObjects += 1;
                manifest.totalBytes += buf.length;
            }
            continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
        } while (continuationToken);
    }

    await fs.writeFile(
        path.join(outDir, 'garage-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf8',
    );
    console.log(
        JSON.stringify({
            status: 'ok',
            mode: 'export',
            buckets: manifest.buckets,
            totalObjects: manifest.totalObjects,
            totalBytes: manifest.totalBytes,
        }),
    );
}

async function importBuckets(inDir) {
    const manifestRaw = await fs.readFile(path.join(inDir, 'garage-manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestRaw);
    let restoredCount = 0;

    for (const entry of manifest.objects || []) {
        const filePath = path.join(inDir, ...entry.relativePath.split('/'));
        const buf = await fs.readFile(filePath);
        const sha256 = createHash('sha256').update(buf).digest('hex');
        if (sha256 !== entry.sha256) {
            throw new Error(
                `Checksum mismatch for ${entry.bucket}/${entry.key}: expected ${entry.sha256}, got ${sha256}`,
            );
        }
        await s3.send(
            new PutObjectCommand({
                Bucket: entry.bucket,
                Key: entry.key,
                Body: buf,
                ContentType: entry.contentType || 'application/octet-stream',
            }),
        );
        restoredCount += 1;
    }

    console.log(
        JSON.stringify({
            status: 'ok',
            mode: 'import',
            restoredObjects: restoredCount,
        }),
    );
}

if (mode === 'export') {
    exportBuckets(targetDir).catch((err) => {
        console.error(err.message || err);
        process.exit(1);
    });
} else {
    importBuckets(targetDir).catch((err) => {
        console.error(err.message || err);
        process.exit(1);
    });
}
