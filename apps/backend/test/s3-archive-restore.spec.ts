import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Minimal S3-compatible path-style HTTP server for end-to-end testing of `s3-archive-helper.mjs`
 * (`export`, `import`, `verify-keys`, and isolated `rehearse` with product-image verification & cleanup).
 */
function startInMemoryS3Server(initialBuckets: string[]) {
    const store = new Map<string, Map<string, { body: Buffer; contentType: string }>>();
    for (const b of initialBuckets) {
        store.set(b, new Map());
    }

    const escapeXml = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const server = http.createServer((req, res) => {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        const parts = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
        const bucket = parts[0] ? decodeURIComponent(parts[0]) : '';
        const objectKey = parts.slice(1).map(decodeURIComponent).join('/');

        const bucketMap = store.get(bucket);
        if (!bucketMap) {
            res.writeHead(404, { 'Content-Type': 'application/xml' });
            res.end('<Error><Code>NoSuchBucket</Code></Error>');
            return;
        }

        // HeadBucket
        if (!objectKey && req.method === 'HEAD') {
            res.writeHead(200);
            res.end();
            return;
        }

        // ListObjectsV2
        if (!objectKey && req.method === 'GET') {
            const itemsXml = [...bucketMap.entries()]
                .map(
                    ([k, v]) =>
                        `<Contents><Key>${escapeXml(k)}</Key><Size>${v.body.length}</Size></Contents>`,
                )
                .join('');
            const xml =
                `<?xml version="1.0" encoding="UTF-8"?>` +
                `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
                `<Name>${escapeXml(bucket)}</Name><IsTruncated>false</IsTruncated>` +
                `${itemsXml}</ListBucketResult>`;
            res.writeHead(200, { 'Content-Type': 'application/xml' });
            res.end(xml);
            return;
        }

        // PutObject
        if (objectKey && req.method === 'PUT') {
            const chunks: Buffer[] = [];
            req.on('data', (chunk: Buffer) => chunks.push(chunk));
            req.on('end', () => {
                const body = Buffer.concat(chunks);
                bucketMap.set(objectKey, {
                    body,
                    contentType:
                        (req.headers['content-type'] as string) || 'application/octet-stream',
                });
                res.writeHead(200, { ETag: '"mock-etag"' });
                res.end();
            });
            return;
        }

        // HeadObject
        if (objectKey && req.method === 'HEAD') {
            const obj = bucketMap.get(objectKey);
            if (!obj) {
                res.writeHead(404);
                res.end();
                return;
            }
            res.writeHead(200, {
                'Content-Type': obj.contentType,
                'Content-Length': String(obj.body.length),
            });
            res.end();
            return;
        }

        // GetObject
        if (objectKey && req.method === 'GET') {
            const obj = bucketMap.get(objectKey);
            if (!obj) {
                res.writeHead(404, { 'Content-Type': 'application/xml' });
                res.end('<Error><Code>NoSuchKey</Code></Error>');
                return;
            }
            res.writeHead(200, {
                'Content-Type': obj.contentType,
                'Content-Length': String(obj.body.length),
            });
            res.end(obj.body);
            return;
        }

        // DeleteObject
        if (objectKey && req.method === 'DELETE') {
            bucketMap.delete(objectKey);
            res.writeHead(204);
            res.end();
            return;
        }

        res.writeHead(405);
        res.end();
    });

    return new Promise<{
        endpoint: string;
        store: typeof store;
        close: () => Promise<void>;
    }>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            resolve({
                endpoint: `http://127.0.0.1:${port}`,
                store,
                close: () =>
                    new Promise<void>((done) => {
                        server.close(() => done());
                    }),
            });
        });
    });
}

describe('Garage S3 Archive Export, Import, Product-Image Verification & Isolated Rehearsal', () => {
    const helperScript = path.resolve(__dirname, '../../../scripts/backup/s3-archive-helper.mjs');
    let tmpDir: string;
    let s3Mock: Awaited<ReturnType<typeof startInMemoryS3Server>>;

    beforeEach(async () => {
        tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'webshop-s3-rehearse-'));
        s3Mock = await startInMemoryS3Server([
            'product-images',
            'category-images',
            'user-avatars',
            'documents',
        ]);
    });

    afterEach(async () => {
        await s3Mock.close();
        await fs.rm(tmpDir, { recursive: true, force: true });
    });

    const runHelper = async (args: string[]) => {
        return execFileAsync(process.execPath, [helperScript, ...args], {
            env: {
                ...process.env,
                S3_ENDPOINT: s3Mock.endpoint,
                S3_REGION: 'garage',
                S3_ACCESS_KEY: 'GKTESTKEY',
                S3_SECRET_KEY: '0123456789abcdef',
            },
        });
    };

    it('exports, rehearses isolated restore + verifies product images + cleans up rehearsal keys, and imports safely', async () => {
        const productsBucket = s3Mock.store.get('product-images')!;
        productsBucket.set('products/migrated/watch-1001-detail.webp', {
            body: Buffer.from('RIFF-WEBP-DETAIL-1001-PAYLOAD'),
            contentType: 'image/webp',
        });
        productsBucket.set('products/migrated/watch-1001-thumb.webp', {
            body: Buffer.from('RIFF-WEBP-THUMB-1001-PAYLOAD'),
            contentType: 'image/webp',
        });

        const exportDir = path.join(tmpDir, 'garage-backup');
        const exportOut = await runHelper(['export', exportDir]);
        expect(JSON.parse(exportOut.stdout.trim())).toMatchObject({
            status: 'ok',
            mode: 'export',
            totalObjects: 2,
        });

        // Write expected product media keys extracted from restored DB
        const expectedKeysFile = path.join(tmpDir, 'expected-product-media.txt');
        await fs.writeFile(
            expectedKeysFile,
            [
                'product-images|products/migrated/watch-1001-detail.webp',
                'product-images|products/migrated/watch-1001-thumb.webp',
            ].join('\n'),
            'utf8',
        );

        // Run isolated rehearsal: restores under `__restore_rehearsal_test/...`, verifies product media, and cleans up
        const rehearseOut = await runHelper([
            'rehearse',
            exportDir,
            '__restore_rehearsal_20261227',
            expectedKeysFile,
        ]);
        expect(JSON.parse(rehearseOut.stdout.trim())).toMatchObject({
            status: 'ok',
            mode: 'rehearse',
            rehearsedObjects: 2,
            verifiedProductMediaCount: 2,
        });

        // Rehearsal keys must be 100% cleaned up while live keys remain intact
        expect([...productsBucket.keys()].sort()).toEqual([
            'products/migrated/watch-1001-detail.webp',
            'products/migrated/watch-1001-thumb.webp',
        ]);

        // If a restored product in DB references an image missing from the Garage archive, rehearsal MUST fail AND clean up!
        const missingKeysFile = path.join(tmpDir, 'missing-product-media.txt');
        await fs.writeFile(
            missingKeysFile,
            [
                'product-images|products/migrated/watch-1001-detail.webp',
                'product-images|products/migrated/missing-9999-detail.webp',
            ].join('\n'),
            'utf8',
        );

        await expect(
            runHelper(['rehearse', exportDir, '__restore_rehearsal_missing', missingKeysFile]),
        ).rejects.toThrow();

        // Even on failure, temporary rehearsal objects are cleaned up in finally
        expect([...productsBucket.keys()].some((k) => k.startsWith('__restore_rehearsal_'))).toBe(
            false,
        );

        // Simulate empty Garage target before live restore: import restores & verifies objects before DB cutover
        productsBucket.clear();
        const importOut = await runHelper(['import', exportDir]);
        expect(JSON.parse(importOut.stdout.trim())).toMatchObject({
            status: 'ok',
            mode: 'import',
            restoredObjects: 2,
        });

        const verifyOut = await runHelper(['verify-keys', expectedKeysFile]);
        expect(JSON.parse(verifyOut.stdout.trim())).toMatchObject({
            status: 'ok',
            mode: 'verify-keys',
            verifiedProductMediaCount: 2,
        });
    });
});
