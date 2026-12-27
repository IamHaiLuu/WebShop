/**
 * End-to-End Browser Regression Suite for Julie WebShop 2.0
 * Covers core customer & admin user journeys in a real Chromium browser via CDP:
 *   1) Opening and closing the mobile off-canvas navigation menu using keyboard (Enter / Escape).
 *   2) Searching products and paginating search results via URL query parameters.
 *   3) Adding and removing items in the shopping cart, then completing Mock Payment checkout.
 *   4) Displaying an accessible error alert when loading a product list fails and recovering via "Thử lại".
 *   5) Finding an old order beyond >100 orders in Admin Orders by both order code and customer name.
 *
 * Usage:
 *   pnpm test:e2e
 *   FRONTEND_BASE_URL=http://127.0.0.1:8080 node scripts/test-browser-e2e.mjs
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BASE_URL = (process.env.FRONTEND_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const POSTGRES_CONTAINER = process.env.POSTGRES_CONTAINER || 'webshop-postgres';
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'Admin@123456';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveBrowserBinary() {
    const candidates = [
        process.env.CHROME_BIN,
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium-browser',
        '/usr/bin/chromium',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);

    for (const candidate of candidates) {
        try {
            await fs.access(candidate);
            return candidate;
        } catch {
            // continue
        }
    }
    throw new Error(
        'No Chromium/Chrome/Edge executable found. Set CHROME_BIN to run browser E2E tests.',
    );
}

function runPsql(sql) {
    return execFileSync(
        'docker',
        [
            'exec',
            '-i',
            POSTGRES_CONTAINER,
            'psql',
            '-U',
            process.env.POSTGRES_USER || 'webshop_app',
            '-d',
            process.env.POSTGRES_DB || 'webshop_v2',
            '-v',
            'ON_ERROR_STOP=1',
            '-t',
            '-A',
        ],
        { input: sql, encoding: 'utf8' },
    ).trim();
}

function seedE2EFixtureOrders() {
    const sql = `
DO $$
DECLARE
    v_old_user_id INT;
    v_recent_user_id INT;
    v_order_id INT;
    i INT;
BEGIN
    INSERT INTO users (username, email, fullname, password_hash, is_active, updated_at)
    VALUES ('e2e_old_customer', 'e2e_old_customer@test.local', 'Đặng Thị Hồng Nhung', 'argon2-e2e-fixture', true, NOW())
    ON CONFLICT (username) DO UPDATE SET fullname = EXCLUDED.fullname
    RETURNING id INTO v_old_user_id;

    INSERT INTO users (username, email, fullname, password_hash, is_active, updated_at)
    VALUES ('e2e_recent_customer', 'e2e_recent_customer@test.local', 'Trần Minh Quân', 'argon2-e2e-fixture', true, NOW())
    ON CONFLICT (username) DO UPDATE SET fullname = EXCLUDED.fullname
    RETURNING id INTO v_recent_user_id;

    DELETE FROM orders WHERE order_code LIKE 'WS-E2E100-%';

    INSERT INTO orders (
        order_code, user_id, address, country, postal_code,
        order_status, payment_status, currency, subtotal_amount, shipping_fee_usd, total_amount,
        created_at, updated_at
    ) VALUES (
        'WS-E2E100-OLDEST', v_old_user_id, 'Số 10 Nguyễn Trãi, Hà Đông, Hà Nội', 'Vietnam', '100000',
        'COMPLETED', 'PAID', 'USD', 190.00, 0.00, 190.00,
        TIMESTAMPTZ '2024-01-01 08:00:00+00', TIMESTAMPTZ '2024-01-01 08:00:00+00'
    ) RETURNING id INTO v_order_id;

    INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, product_image_snapshot, unit_price, quantity, line_total)
    VALUES (gen_random_uuid(), v_order_id, 1001, 'Aniseed Syrup', '/assets/img/logo.png', 190.00, 1, 190.00);

    FOR i IN 1..105 LOOP
        INSERT INTO orders (
            order_code, user_id, address, country, postal_code,
            order_status, payment_status, currency, subtotal_amount, shipping_fee_usd, total_amount,
            created_at, updated_at
        ) VALUES (
            'WS-E2E100-NEW-' || lpad(i::text, 3, '0'),
            v_recent_user_id,
            '88 Cầu Giấy, Hà Nội',
            'Vietnam',
            '100000',
            'CONFIRMED',
            'PAID',
            'USD',
            25.00,
            0.00,
            25.00,
            TIMESTAMPTZ '2026-02-01 00:00:00+00' + (i || ' minutes')::interval,
            TIMESTAMPTZ '2026-02-01 00:00:00+00' + (i || ' minutes')::interval
        );
    END LOOP;
END $$;
SELECT COUNT(*) FROM orders;
`;
    return Number(runPsql(sql).split(/\r?\n/).pop());
}

function cleanupE2EArtifacts(addressMarker, preTestStock1012) {
    const safeStock = Number.isInteger(preTestStock1012) ? preTestStock1012 : 86;
    const sql = `
DELETE FROM inventory_transactions WHERE order_id IN (SELECT id FROM orders WHERE order_code LIKE 'WS-E2E100-%' OR address LIKE '%${addressMarker}%');
DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE order_code LIKE 'WS-E2E100-%' OR address LIKE '%${addressMarker}%');
DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE order_code LIKE 'WS-E2E100-%' OR address LIKE '%${addressMarker}%');
DELETE FROM orders WHERE order_code LIKE 'WS-E2E100-%' OR address LIKE '%${addressMarker}%';
DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id IN (SELECT id FROM users WHERE username IN ('e2e_old_customer', 'e2e_recent_customer', 'e2e_julie_buyer')));
DELETE FROM carts WHERE user_id IN (SELECT id FROM users WHERE username IN ('e2e_old_customer', 'e2e_recent_customer', 'e2e_julie_buyer'));
DELETE FROM users WHERE username IN ('e2e_old_customer', 'e2e_recent_customer', 'e2e_julie_buyer') AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = users.id);
UPDATE products SET quantity = ${safeStock} WHERE id = 1012;
SELECT setval(pg_get_serial_sequence('orders', 'id'), COALESCE((SELECT MAX(id) FROM orders), 1), true);
SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), true);
`;
    runPsql(sql);
}

class CdpClient {
    constructor(wsUrl) {
        this.ws = new WebSocket(wsUrl);
        this.nextId = 1;
        this.pending = new Map();
        this.listeners = new Map();
    }

    async connect() {
        await new Promise((resolve, reject) => {
            this.ws.addEventListener('open', resolve, { once: true });
            this.ws.addEventListener('error', reject, { once: true });
        });
        this.ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(String(ev.data));
            if (msg.id && this.pending.has(msg.id)) {
                const { resolve, reject } = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error) reject(new Error(msg.error.message));
                else resolve(msg.result);
            } else if (msg.method && this.listeners.has(msg.method)) {
                for (const fn of this.listeners.get(msg.method)) {
                    fn(msg.params);
                }
            }
        });
    }

    on(method, fn) {
        const list = this.listeners.get(method) || [];
        list.push(fn);
        this.listeners.set(method, list);
    }

    clearListeners(method) {
        this.listeners.delete(method);
    }

    send(method, params = {}) {
        const id = this.nextId++;
        const callerErr = new Error(`${method} failed`);
        return new Promise((resolve, reject) => {
            this.pending.set(id, {
                resolve,
                reject: (err) => {
                    callerErr.message = `${method}: ${err.message}`;
                    reject(callerErr);
                },
            });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }

    waitForEvent(method, timeoutMs = 20000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                cleanup();
                reject(new Error(`Timed out waiting for ${method}`));
            }, timeoutMs);
            const handler = (params) => {
                cleanup();
                resolve(params);
            };
            const cleanup = () => {
                clearTimeout(timer);
                this.listeners.set(
                    method,
                    (this.listeners.get(method) || []).filter((fn) => fn !== handler),
                );
            };
            this.on(method, handler);
        });
    }

    async navigate(url) {
        const loadEvent = this.waitForEvent('Page.loadEventFired', 25000);
        await this.send('Page.navigate', { url });
        await loadEvent;
    }

    async pressKey(key, code, windowsVirtualKeyCode) {
        const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
        await this.send('Input.dispatchKeyEvent', {
            type: text ? 'keyDown' : 'rawKeyDown',
            key,
            code,
            ...(text ? { text, unmodifiedText: text } : {}),
            windowsVirtualKeyCode,
            nativeVirtualKeyCode: windowsVirtualKeyCode,
        });
        await this.send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            windowsVirtualKeyCode,
            nativeVirtualKeyCode: windowsVirtualKeyCode,
        });
    }

    close() {
        this.ws.close();
    }
}

function assertCheck(condition, message, context) {
    if (!condition) {
        throw new Error(`E2E Assertion Failed: ${message} — ${JSON.stringify(context ?? {})}`);
    }
}

async function main() {
    const browserBin = await resolveBrowserBinary();
    const addressMarker = `E2E_MOCK_${Date.now()}`;
    const preTestStock1012 = Number(
        runPsql('SELECT quantity FROM products WHERE id = 1012;') || '86',
    );
    const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'webshop-e2e-'));
    const cdpPort = 9388;

    const totalSeededOrders = seedE2EFixtureOrders();

    const browser = spawn(
        browserBin,
        [
            '--headless=new',
            '--disable-gpu',
            '--hide-scrollbars',
            '--no-first-run',
            '--no-default-browser-check',
            `--remote-debugging-port=${cdpPort}`,
            `--user-data-dir=${profileDir}`,
            'about:blank',
        ],
        { stdio: 'ignore' },
    );

    try {
        let targets = null;
        for (let i = 0; i < 30; i++) {
            try {
                const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
                targets = await res.json();
                if (Array.isArray(targets) && targets.length > 0) break;
            } catch {
                // wait for CDP
            }
            await sleep(250);
        }

        const pageTarget = targets?.find((t) => t.type === 'page');
        assertCheck(Boolean(pageTarget?.webSocketDebuggerUrl), 'Chrome CDP page target ready');

        const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
        await cdp.connect();
        await cdp.send('Page.enable');
        await cdp.send('Network.enable');
        await cdp.send('Runtime.enable');
        await cdp.send('Page.bringToFront');

        const results = {};

        // =====================================================================
        // 1. Mobile Off-Canvas Menu: Open & Close via Keyboard (Enter & Escape)
        // =====================================================================
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 390,
            height: 844,
            deviceScaleFactor: 1,
            mobile: true,
        });
        await cdp.navigate(`${BASE_URL}/`);

        await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 30; i++) {
                    const btn = document.querySelector('button.btn-menu');
                    if (btn && Object.keys(btn).some(k => k.startsWith('__react'))) {
                        btn.focus();
                        break;
                    }
                    await sleep(150);
                }
                return document.activeElement?.className;
            })()`,
        });

        // Press real keyboard Enter on focused mobile menu button
        await cdp.pressKey('Enter', 'Enter', 13);
        await sleep(120);

        const mobileOpenState = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 20; i++) {
                    const drawer = document.querySelector('aside.off-canvas-wrapper');
                    if (
                        drawer?.classList.contains('active') &&
                        document.activeElement?.classList.contains('btn-menu-close')
                    ) {
                        break;
                    }
                    await sleep(50);
                }
                await sleep(60);
                const drawer = document.querySelector('aside.off-canvas-wrapper');
                return {
                    isOpen: Boolean(drawer?.classList.contains('active')),
                    ariaHidden: drawer?.getAttribute('aria-hidden'),
                    focusedInsideCloseBtn: document.activeElement?.classList.contains('btn-menu-close') || false,
                };
            })()`,
        });
        assertCheck(
            mobileOpenState.result.value.isOpen &&
                mobileOpenState.result.value.ariaHidden === 'false' &&
                mobileOpenState.result.value.focusedInsideCloseBtn,
            'Mobile menu opens on keyboard Enter and moves focus to close button',
            mobileOpenState.result.value,
        );

        // Press real keyboard Escape to close mobile menu and restore focus
        await cdp.pressKey('Escape', 'Escape', 27);
        await sleep(250);

        const mobileClosedState = await cdp.send('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
                const drawer = document.querySelector('aside.off-canvas-wrapper');
                return {
                    isClosed: !drawer?.classList.contains('active'),
                    ariaHidden: drawer?.getAttribute('aria-hidden'),
                    focusRestoredToToggle: document.activeElement?.classList.contains('btn-menu') || false,
                };
            })()`,
        });
        assertCheck(
            mobileClosedState.result.value.isClosed &&
                mobileClosedState.result.value.ariaHidden === 'true' &&
                mobileClosedState.result.value.focusRestoredToToggle,
            'Mobile menu closes on keyboard Escape and restores focus to toggle button',
            mobileClosedState.result.value,
        );
        results.mobileKeyboardMenu = 'passed';

        // =====================================================================
        // 2. Product Search & URL Pagination
        // =====================================================================
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1440,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await cdp.navigate(`${BASE_URL}/search?keyword=a&size=4`);

        const searchFlow = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 30; i++) {
                    if (document.querySelector('div.product-item')) break;
                    await sleep(150);
                }
                const totalItems = Number(document.querySelector('.search-info .text-primary')?.textContent?.trim() || '0');
                const page1Count = document.querySelectorAll('div.product-item').length;
                document.querySelector('.pagination-nav a.next')?.click();
                for (let i = 0; i < 30; i++) {
                    if (
                        location.search.includes('page=1') &&
                        document.querySelector('.pagination-nav a.active')?.textContent?.trim() === '2'
                    ) {
                        break;
                    }
                    await sleep(150);
                }
                return {
                    totalItems,
                    page1Count,
                    urlAfterNext: location.pathname + location.search,
                    activePage: document.querySelector('.pagination-nav a.active')?.textContent?.trim(),
                };
            })()`,
        });
        assertCheck(
            searchFlow.result.value.totalItems > 4 &&
                searchFlow.result.value.page1Count === 4 &&
                searchFlow.result.value.urlAfterNext.includes('keyword=a') &&
                searchFlow.result.value.urlAfterNext.includes('page=1') &&
                searchFlow.result.value.activePage === '2',
            'Product search displays API total count and paginates via URL',
            searchFlow.result.value,
        );
        results.productSearchPagination = searchFlow.result.value;

        // =====================================================================
        // 3. Retry When Loading Product List Fails
        // =====================================================================
        let failProductsApi = true;
        await cdp.send('Fetch.enable', {
            patterns: [{ urlPattern: '*/api/v1/products*' }],
        });
        cdp.on('Fetch.requestPaused', (params) => {
            if (failProductsApi) {
                void cdp.send('Fetch.failRequest', {
                    requestId: params.requestId,
                    errorReason: 'Failed',
                });
            } else {
                void cdp.send('Fetch.continueRequest', {
                    requestId: params.requestId,
                });
            }
        });

        await cdp.navigate(`${BASE_URL}/search?keyword=Syrup`);
        const errorRendered = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 40; i++) {
                    if (document.querySelector('.list-load-error[role="alert"]')) break;
                    await sleep(150);
                }
                const alertEl = document.querySelector('.list-load-error[role="alert"]');
                return {
                    hasAlert: Boolean(alertEl),
                    hasRetryBtn: Boolean(alertEl?.querySelector('button')),
                };
            })()`,
        });
        assertCheck(
            errorRendered.result.value.hasAlert && errorRendered.result.value.hasRetryBtn,
            'List error state alert and retry button render on API failure',
            errorRendered.result.value,
        );

        // Restore network and click "Thử lại"
        failProductsApi = false;
        const recoveredAfterRetry = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                document.querySelector('.list-load-error[role="alert"] button')?.click();
                for (let i = 0; i < 30; i++) {
                    if (document.querySelectorAll('div.product-item').length > 0) break;
                    await sleep(150);
                }
                return {
                    recoveredCount: document.querySelectorAll('div.product-item').length,
                    alertGone: !document.querySelector('.list-load-error[role="alert"]'),
                };
            })()`,
        });
        await cdp.send('Fetch.disable');
        cdp.clearListeners('Fetch.requestPaused');
        assertCheck(
            recoveredAfterRetry.result.value.recoveredCount > 0 &&
                recoveredAfterRetry.result.value.alertGone,
            'Clicking retry button reloads product cards cleanly',
            recoveredAfterRetry.result.value,
        );
        results.errorRetryFlow = recoveredAfterRetry.result.value;

        // =====================================================================
        // 4. Add & Remove Items in Cart + Mock Payment Checkout
        // =====================================================================
        await cdp.navigate(`${BASE_URL}/about`);
        await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const s1 = await fetch('/api/v1/auth/me', { credentials: 'include' }).then(r => r.json());
                let csrf = s1?.data?.csrfToken || '';
                const call = async (url, method, body) => {
                    const r = await fetch(url, {
                        method, credentials: 'include',
                        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                        body: body ? JSON.stringify(body) : undefined,
                    });
                    const j = await r.json().catch(() => ({}));
                    if (j?.data?.csrfToken) csrf = j.data.csrfToken;
                    return { status: r.status, j };
                };
                const buyer = {
                    username: 'e2e_julie_buyer',
                    password: 'E2eBuyerUser#2026',
                    fullname: 'Khách Kiểm Thử E2E',
                    email: 'e2e_julie_buyer@test.local',
                };
                let login = await call('/api/v1/auth/login', 'POST', {
                    username: buyer.username,
                    password: buyer.password,
                    rememberMe: false,
                });
                if (login.status !== 200 && login.status !== 201) {
                    await call('/api/v1/auth/register', 'POST', buyer);
                    await call('/api/v1/auth/login', 'POST', {
                        username: buyer.username,
                        password: buyer.password,
                        rememberMe: false,
                    });
                }
                const s2 = await fetch('/api/v1/auth/me', { credentials: 'include' }).then(r => r.json());
                csrf = s2?.data?.csrfToken || csrf;
                await call('/api/v1/cart', 'DELETE');
                return true;
            })()`,
        });

        // Add product #1012 and #1014 via UI product detail "Add to cart" button
        for (const pid of [1012, 1014]) {
            await cdp.navigate(`${BASE_URL}/product/detail/${pid}`);
            await cdp.send('Runtime.evaluate', {
                awaitPromise: true,
                returnByValue: true,
                expression: `(async () => {
                    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                    for (let i = 0; i < 40; i++) {
                        const btn = document.querySelector('a.btn-payment');
                        const authedMenuReady = Boolean(document.querySelector('a[href="/order/list"]'));
                        if (btn && authedMenuReady && Object.keys(btn).some(k => k.startsWith('__react'))) {
                            btn.click();
                            break;
                        }
                        await sleep(100);
                    }
                    return true;
                })()`,
            });
            for (let i = 0; i < 40; i++) {
                await sleep(150);
                try {
                    const loc = await cdp.send('Runtime.evaluate', {
                        returnByValue: true,
                        expression: `location.pathname`,
                    });
                    if (loc?.result?.value === '/cart/view') break;
                } catch {
                    // ignore transient navigation
                }
            }
        }

        // Verify 2 rows in /cart/view, remove 1 item (#1014 Tofu), verify 1 row remains
        const cartAddRemove = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 30; i++) {
                    if (document.querySelectorAll('.cart-table tbody tr').length === 2) break;
                    await sleep(150);
                }
                const rowsBeforeRemove = document.querySelectorAll('.cart-table tbody tr').length;
                const removeBtns = document.querySelectorAll('.indecor-product-remove a');
                removeBtns[1]?.click();
                for (let i = 0; i < 30; i++) {
                    if (document.querySelectorAll('.cart-table tbody tr').length === 1) break;
                    await sleep(150);
                }
                const rowsAfterRemove = document.querySelectorAll('.cart-table tbody tr').length;
                return { rowsBeforeRemove, rowsAfterRemove };
            })()`,
        });
        assertCheck(
            cartAddRemove.result.value.rowsBeforeRemove === 2 &&
                cartAddRemove.result.value.rowsAfterRemove === 1,
            'Adding 2 products and removing 1 product in /cart/view updates cart table accurately',
            cartAddRemove.result.value,
        );

        // Complete checkout via Mock Payment Gateway (checkout triggers hard window.location.href redirect)
        await cdp.navigate(`${BASE_URL}/cart/checkout`);
        await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 30; i++) {
                    if (document.querySelector('#checkout-address')) break;
                    await sleep(150);
                }
                const addrInput = document.querySelector('#checkout-address');
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
                    addrInput,
                    ${JSON.stringify(`10 Nguyễn Trãi ${addressMarker}`)},
                );
                addrInput.dispatchEvent(new Event('input', { bubbles: true }));
                await sleep(100);
                document.querySelector('button.btn-shipping')?.click();
                return true;
            })()`,
        });

        let reachedMockGateway = false;
        for (let i = 0; i < 40; i++) {
            await sleep(200);
            try {
                const check = await cdp.send('Runtime.evaluate', {
                    returnByValue: true,
                    expression: `({ path: location.pathname, hasBtn: Boolean(document.querySelector('button.btn-success')) })`,
                });
                if (
                    check?.result?.value?.path === '/payment/mock' &&
                    check?.result?.value?.hasBtn
                ) {
                    reachedMockGateway = true;
                    break;
                }
            } catch {
                // ignore transient context reset during hard navigation
            }
        }

        if (reachedMockGateway) {
            await cdp.send('Runtime.evaluate', {
                expression: `document.querySelector('button.btn-success')?.click()`,
            });
        }

        let completedPaymentSuccess = false;
        for (let i = 0; i < 40; i++) {
            await sleep(200);
            try {
                const check = await cdp.send('Runtime.evaluate', {
                    returnByValue: true,
                    expression: `location.pathname`,
                });
                if (check?.result?.value === '/payment/success') {
                    completedPaymentSuccess = true;
                    break;
                }
            } catch {
                // ignore transient context reset during navigation
            }
        }

        const mockCheckoutFlow = {
            result: { value: { reachedMockGateway, completedPaymentSuccess } },
        };
        assertCheck(
            mockCheckoutFlow.result.value.reachedMockGateway &&
                mockCheckoutFlow.result.value.completedPaymentSuccess,
            'Checkout completes end-to-end via Mock Payment gateway to /payment/success',
            mockCheckoutFlow.result.value,
        );
        results.cartAndMockCheckout = {
            ...cartAddRemove.result.value,
            ...mockCheckoutFlow.result.value,
        };

        // =====================================================================
        // 5. Find Old Order Beyond >100 Orders in Admin Orders UI
        // =====================================================================
        await cdp.navigate(`${BASE_URL}/about`);
        await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const s1 = await fetch('/api/v1/auth/me', { credentials: 'include' }).then(r => r.json());
                let csrf = s1?.data?.csrfToken || '';
                await fetch('/api/v1/auth/logout', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'X-CSRF-Token': csrf },
                });
                const s2 = await fetch('/api/v1/auth/me', { credentials: 'include' }).then(r => r.json());
                csrf = s2?.data?.csrfToken || '';
                const r = await fetch('/api/v1/auth/login', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                    body: JSON.stringify({
                        username: ${JSON.stringify(ADMIN_USERNAME)},
                        password: ${JSON.stringify(ADMIN_PASSWORD)},
                        rememberMe: false,
                    }),
                });
                return r.status;
            })()`,
        });

        await cdp.navigate(`${BASE_URL}/admin/orders`);
        const adminSearchOldOrder = await cdp.send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                for (let i = 0; i < 30; i++) {
                    if (document.querySelector('#search-orders-input')) break;
                    await sleep(150);
                }
                const setSearch = (val) => {
                    const el = document.querySelector('#search-orders-input');
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                };

                // Search by old order code (>105 newer orders exist above it)
                setSearch('WS-E2E100-OLDEST');
                for (let i = 0; i < 30; i++) {
                    const rows = document.querySelectorAll('tbody tr');
                    if (rows.length === 1 && rows[0].textContent?.includes('WS-E2E100-OLDEST')) break;
                    await sleep(150);
                }
                const foundByOrderCode =
                    document.querySelectorAll('tbody tr').length === 1 &&
                    Boolean(document.querySelector('tbody tr')?.textContent?.includes('Đặng Thị Hồng Nhung'));

                // Search by accent-insensitive customer name
                setSearch('Dang Thi Hong Nhung');
                await sleep(350);
                for (let i = 0; i < 30; i++) {
                    if (document.querySelector('tbody')?.textContent?.includes('WS-E2E100-OLDEST')) break;
                    await sleep(150);
                }
                const foundByCustomerName = Boolean(
                    document.querySelector('tbody')?.textContent?.includes('WS-E2E100-OLDEST'),
                );

                return { foundByOrderCode, foundByCustomerName };
            })()`,
        });
        assertCheck(
            adminSearchOldOrder.result.value.foundByOrderCode &&
                adminSearchOldOrder.result.value.foundByCustomerName,
            'Admin Orders UI finds old order (>100 orders) by both order code and customer name',
            adminSearchOldOrder.result.value,
        );
        results.adminSearchOldOrderOver100 = {
            totalSeededOrders,
            ...adminSearchOldOrder.result.value,
        };

        console.log(JSON.stringify({ status: 'ok', baseUrl: BASE_URL, results }, null, 2));
        cdp.close();
    } finally {
        browser.kill();
        cleanupE2EArtifacts(addressMarker, preTestStock1012);
        await sleep(300);
        await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
    }
}

main().catch((err) => {
    console.error(err?.stack || err?.message || err);
    process.exit(1);
});
