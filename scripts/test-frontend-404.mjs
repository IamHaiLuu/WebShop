/**
 * Automated HTTP 404 Regression Check for Next.js Production Build
 * Verifies that:
 *   1) Nonexistent Storefront routes return real HTTP 404 (not 200 OK).
 *   2) Nonexistent product detail URLs (`/product/detail/99999999`) return real HTTP 404.
 *   3) Invalid non-numeric product detail URLs (`/product/detail/not-a-number`) return real HTTP 404.
 *   4) Existing product detail URLs (`/product/detail/1001`) return HTTP 200.
 *
 * Usage:
 *   node scripts/test-frontend-404.mjs
 *   FRONTEND_BASE_URL=http://127.0.0.1:8080 node scripts/test-frontend-404.mjs
 */

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '../apps/frontend');
const nextBin = path.resolve(frontendDir, 'node_modules/next/dist/bin/next');

function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 34567;
            srv.close(() => resolve(port));
        });
        srv.on('error', reject);
    });
}

function startMockBackendApi() {
    const sampleProduct1001 = {
        id: 1001,
        name: 'Aniseed Syrup',
        price: '190.00',
        priceNumber: 190,
        currency: 'USD',
        quantity: 15,
        available: true,
        imageUrl: '/assets/img/logo.png',
        thumbnailUrl: '/assets/img/logo.png',
        primaryMediaId: null,
        categoryId: '1000',
        category: {
            id: '1000',
            name: 'Đồng hồ đeo tay',
            note: 'Đồng hồ',
            description: 'Đồng hồ đeo tay chất lượng cao',
        },
        createDate: '2025-06-20',
        createdAt: '2025-06-20T00:00:00.000Z',
        updatedAt: '2025-06-20T00:00:00.000Z',
        relatedProducts: [],
    };

    const srv = http.createServer((req, res) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        if (url.pathname === '/api/v1/products/1001') {
            res.writeHead(200);
            res.end(JSON.stringify({ success: true, data: sampleProduct1001 }));
            return;
        }
        if (url.pathname.startsWith('/api/v1/products/')) {
            res.writeHead(404);
            res.end(
                JSON.stringify({
                    success: false,
                    statusCode: 404,
                    error: 'NotFoundException',
                    message: 'Không tìm thấy sản phẩm.',
                }),
            );
            return;
        }
        if (url.pathname === '/api/v1/categories') {
            res.writeHead(200);
            res.end(JSON.stringify({ success: true, data: [] }));
            return;
        }
        res.writeHead(404);
        res.end(JSON.stringify({ success: false, statusCode: 404, message: 'Not Found' }));
    });

    return new Promise((resolve) => {
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            resolve({
                internalApiUrl: `http://127.0.0.1:${port}/api/v1`,
                close: () => new Promise((done) => srv.close(() => done())),
            });
        });
    });
}

async function waitForServer(baseUrl, timeoutMs = 25000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const res = await fetch(`${baseUrl}/about`, { redirect: 'manual' });
            if (res.status > 0) {
                return;
            }
        } catch {
            // waiting for server listen
        }
        await new Promise((r) => setTimeout(r, 350));
    }
    throw new Error(`Timed out waiting for Next.js server at ${baseUrl}`);
}

async function assertRouteStatus(baseUrl, routePath, expectedStatus, mustContainText) {
    const targetUrl = `${baseUrl.replace(/\/$/, '')}${routePath}`;
    const res = await fetch(targetUrl, { redirect: 'manual' });
    const html = await res.text();

    if (res.status !== expectedStatus) {
        throw new Error(
            `HTTP Status Regression Failed! Expected status ${expectedStatus} for ${targetUrl}, but received HTTP ${res.status}.`,
        );
    }
    if (mustContainText && !html.includes(mustContainText)) {
        throw new Error(
            `Response body for ${targetUrl} did not contain expected text "${mustContainText}".`,
        );
    }

    return {
        path: routePath,
        httpStatus: res.status,
    };
}

async function runChecks(baseUrl) {
    const results = [];
    results.push(
        await assertRouteStatus(baseUrl, '/__nonexistent_route_404_regression_check__', 404, '404'),
    );
    results.push(await assertRouteStatus(baseUrl, '/product/detail/99999999', 404, '404'));
    results.push(
        await assertRouteStatus(baseUrl, '/product/detail/not-a-valid-product-id', 404, '404'),
    );
    results.push(await assertRouteStatus(baseUrl, '/product/detail/1001', 200, 'Product Details'));

    console.log(
        JSON.stringify({
            status: 'ok',
            baseUrl,
            checks: results,
        }),
    );
}

async function main() {
    if (process.env.FRONTEND_BASE_URL) {
        await runChecks(process.env.FRONTEND_BASE_URL);
        return;
    }

    const mockApi = await startMockBackendApi();
    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const child = spawn(
        process.execPath,
        [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'],
        {
            cwd: frontendDir,
            env: {
                ...process.env,
                NODE_ENV: 'production',
                INTERNAL_API_URL: mockApi.internalApiUrl,
            },
            stdio: ['ignore', 'pipe', 'pipe'],
        },
    );

    try {
        await waitForServer(baseUrl);
        await runChecks(baseUrl);
    } finally {
        child.kill('SIGTERM');
        await mockApi.close();
    }
}

main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
});
