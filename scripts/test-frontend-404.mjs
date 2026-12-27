/**
 * Automated HTTP 404 Regression Check for Next.js Production Build
 * Verifies that nonexistent Storefront URLs return real HTTP status 404 (not 200 OK).
 *
 * Usage:
 *   node scripts/test-frontend-404.mjs
 *   FRONTEND_BASE_URL=http://127.0.0.1:8080 node scripts/test-frontend-404.mjs
 */

import { spawn } from 'node:child_process';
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

async function assertReal404(baseUrl) {
    const targetUrl = `${baseUrl.replace(/\/$/, '')}/__nonexistent_route_404_regression_check__`;
    const res = await fetch(targetUrl, { redirect: 'manual' });
    const html = await res.text();

    if (res.status !== 404) {
        throw new Error(
            `HTTP 404 Regression Failed! Expected status 404 for ${targetUrl}, but received HTTP ${res.status}.`,
        );
    }
    if (!html.includes('404')) {
        throw new Error(
            `HTTP 404 page body for ${targetUrl} did not contain expected 404 content.`,
        );
    }

    console.log(
        JSON.stringify({
            status: 'ok',
            checkedUrl: targetUrl,
            httpStatus: res.status,
        }),
    );
}

async function main() {
    if (process.env.FRONTEND_BASE_URL) {
        await assertReal404(process.env.FRONTEND_BASE_URL);
        return;
    }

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
            },
            stdio: ['ignore', 'pipe', 'pipe'],
        },
    );

    try {
        await waitForServer(baseUrl);
        await assertReal404(baseUrl);
    } finally {
        child.kill('SIGTERM');
    }
}

main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
});
