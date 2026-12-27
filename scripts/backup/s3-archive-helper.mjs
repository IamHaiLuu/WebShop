/**
 * Garage S3 Consistent Object & Metadata Export / Import / Rehearsal Helper
 * Runs either inside `webshop-backend` container (over isolated `data-network`)
 * or on host during local development.
 *
 * Usage:
 *   node s3-archive-helper.mjs export <directory>
 *   node s3-archive-helper.mjs import <directory>
 *   node s3-archive-helper.mjs verify-keys <expectedKeysFile>
 *   node s3-archive-helper.mjs rehearse <directory> <tempPrefix> [expectedKeysFile]
 */

import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createHash } from 'node:crypto';

const hostBackendPkg = new URL('../../apps/backend/package.json', import.meta.url);
const localRequire = existsSync(hostBackendPkg)
    ? createRequire(hostBackendPkg)
    : createRequire(import.meta.url);
const {
    S3Client,
    ListObjectsV2Command,
    GetObjectCommand,
    PutObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    DeleteObjectCommand,
} = localRequire('@aws-sdk/client-s3');

const mode = process.argv[2];
const arg1 = process.argv[3];
const arg2 = process.argv[4];
const arg3 = process.argv[5];

const VALID_MODES = ['export', 'import', 'verify-keys', 'rehearse'];

if (!mode || !VALID_MODES.includes(mode) || !arg1) {
    console.error(
        'Usage:\n' +
            '  node s3-archive-helper.mjs export <directory>\n' +
            '  node s3-archive-helper.mjs import <directory>\n' +
            '  node s3-archive-helper.mjs verify-keys <expectedKeysFile>\n' +
            '  node s3-archive-helper.mjs rehearse <directory> <tempPrefix> [expectedKeysFile]',
    );
    process.exit(1);
}

if (mode === 'rehearse' && !arg2) {
    console.error(
        'Usage: node s3-archive-helper.mjs rehearse <directory> <tempPrefix> [expectedKeysFile]',
    );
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

async function parseExpectedKeysFile(keysFilePath) {
    const raw = await fs.readFile(keysFilePath, 'utf8');
    return raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && line.includes('|'))
        .map((line) => {
            const sepIdx = line.indexOf('|');
            return {
                bucket: line.slice(0, sepIdx).trim(),
                key: line.slice(sepIdx + 1).trim(),
            };
        });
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
                if (!item.Key || item.Key.startsWith('__restore_rehearsal_')) continue;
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
    const entries = manifest.objects || [];

    // Phase 1: Validate all local object files and SHA-256 digests BEFORE uploading
    const prepared = [];
    for (const entry of entries) {
        const filePath = path.join(inDir, ...entry.relativePath.split('/'));
        const buf = await fs.readFile(filePath);
        const sha256 = createHash('sha256').update(buf).digest('hex');
        if (sha256 !== entry.sha256) {
            throw new Error(
                `Checksum mismatch for ${entry.bucket}/${entry.key}: expected ${entry.sha256}, got ${sha256}`,
            );
        }
        prepared.push({ entry, buf });
    }

    // Phase 2: Upload all objects to Garage and immediately verify via HeadObject
    let restoredCount = 0;
    for (const { entry, buf } of prepared) {
        await s3.send(
            new PutObjectCommand({
                Bucket: entry.bucket,
                Key: entry.key,
                Body: buf,
                ContentType: entry.contentType || 'application/octet-stream',
            }),
        );
        const head = await s3.send(
            new HeadObjectCommand({
                Bucket: entry.bucket,
                Key: entry.key,
            }),
        );
        if (Number(head.ContentLength ?? -1) !== entry.size) {
            throw new Error(
                `Post-upload size mismatch on Garage for ${entry.bucket}/${entry.key}: expected ${entry.size}, got ${head.ContentLength}`,
            );
        }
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

async function verifyLiveKeys(keysFilePath, keyPrefix = '') {
    const pairs = await parseExpectedKeysFile(keysFilePath);
    const missing = [];
    let verified = 0;

    for (const { bucket, key } of pairs) {
        const targetKey = keyPrefix ? `${keyPrefix}/${key}` : key;
        try {
            const head = await s3.send(
                new HeadObjectCommand({
                    Bucket: bucket,
                    Key: targetKey,
                }),
            );
            if (!head.ContentLength || head.ContentLength <= 0) {
                missing.push(`${bucket}/${key} (0 bytes)`);
            } else {
                verified += 1;
            }
        } catch {
            missing.push(`${bucket}/${key}`);
        }
    }

    if (missing.length > 0) {
        throw new Error(
            `Garage missing ${missing.length} product/media object(s): ${missing.slice(0, 10).join(', ')}`,
        );
    }

    return verified;
}

async function rehearseBuckets(inDir, tempPrefix, expectedKeysFilePath) {
    const cleanPrefix = tempPrefix.replace(/^\/+|\/+$/g, '');
    if (!cleanPrefix.startsWith('__restore_rehearsal_')) {
        throw new Error('Rehearsal prefix must start with "__restore_rehearsal_" for safety.');
    }

    const manifestRaw = await fs.readFile(path.join(inDir, 'garage-manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestRaw);
    const entries = manifest.objects || [];
    const uploadedRehearsalTargets = [];

    try {
        for (const entry of entries) {
            const filePath = path.join(inDir, ...entry.relativePath.split('/'));
            const buf = await fs.readFile(filePath);
            const sha256 = createHash('sha256').update(buf).digest('hex');
            if (sha256 !== entry.sha256) {
                throw new Error(
                    `Archive checksum mismatch for ${entry.bucket}/${entry.key}: expected ${entry.sha256}, got ${sha256}`,
                );
            }

            const rehearsalKey = `${cleanPrefix}/${entry.key}`;
            await s3.send(
                new PutObjectCommand({
                    Bucket: entry.bucket,
                    Key: rehearsalKey,
                    Body: buf,
                    ContentType: entry.contentType || 'application/octet-stream',
                }),
            );
            uploadedRehearsalTargets.push({ bucket: entry.bucket, key: rehearsalKey });

            // Full round-trip readback from Garage to confirm storage engine write + read integrity
            const getRes = await s3.send(
                new GetObjectCommand({
                    Bucket: entry.bucket,
                    Key: rehearsalKey,
                }),
            );
            const roundTripBuf = await streamToBuffer(getRes.Body);
            const roundTripHash = createHash('sha256').update(roundTripBuf).digest('hex');
            if (roundTripBuf.length !== entry.size || roundTripHash !== entry.sha256) {
                throw new Error(
                    `Garage round-trip verification failed for ${entry.bucket}/${rehearsalKey}`,
                );
            }
        }

        let verifiedProductMediaCount = 0;
        if (expectedKeysFilePath) {
            verifiedProductMediaCount = await verifyLiveKeys(expectedKeysFilePath, cleanPrefix);
        }

        console.log(
            JSON.stringify({
                status: 'ok',
                mode: 'rehearse',
                rehearsedObjects: uploadedRehearsalTargets.length,
                verifiedProductMediaCount,
            }),
        );
    } finally {
        for (const target of uploadedRehearsalTargets) {
            try {
                await s3.send(
                    new DeleteObjectCommand({
                        Bucket: target.bucket,
                        Key: target.key,
                    }),
                );
            } catch {
                // Best-effort cleanup of isolated rehearsal prefix
            }
        }
    }
}

async function run() {
    if (mode === 'export') {
        await exportBuckets(arg1);
    } else if (mode === 'import') {
        await importBuckets(arg1);
    } else if (mode === 'verify-keys') {
        const verifiedCount = await verifyLiveKeys(arg1);
        console.log(
            JSON.stringify({
                status: 'ok',
                mode: 'verify-keys',
                verifiedProductMediaCount: verifiedCount,
            }),
        );
    } else if (mode === 'rehearse') {
        await rehearseBuckets(arg1, arg2, arg3);
    }
}

run().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
});
