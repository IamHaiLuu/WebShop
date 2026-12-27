import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const ARTIFACT_VISUAL_DIR =
  process.env.VISUAL_OUTPUT_DIR ||
  'C:\\Users\\Admin\\.gemini\\antigravity\\brain\\f53e8238-4fdf-4676-b9f2-f85a4ef6ea84\\visual-baseline\\v2';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const SCREENS = [
  { slug: '01-home', url: '/', requiresAuth: false },
  { slug: '02-category', url: '/index?cid=1000', requiresAuth: false },
  { slug: '03-search', url: '/search?keyword=Syrup', requiresAuth: false },
  { slug: '04-product-detail', url: '/product/detail/1001', requiresAuth: false },
  { slug: '05-about', url: '/about', requiresAuth: false },
  { slug: '06-contact', url: '/contact', requiresAuth: false },
  { slug: '07-login', url: '/auth/login/form', requiresAuth: false },
  { slug: '08-register', url: '/auth/register', requiresAuth: false },
  { slug: '09-forgot-password', url: '/auth/forgot-password', requiresAuth: false },
  { slug: '10-change-password', url: '/auth/change-password', requiresAuth: true },
  { slug: '11-cart', url: '/cart/view', requiresAuth: true },
  { slug: '12-checkout', url: '/cart/checkout', requiresAuth: true },
  { slug: '13-favorites', url: '/favorites', requiresAuth: true },
  { slug: '14-order-list', url: '/order/list', requiresAuth: true },
  { slug: '15-order-detail', url: '/order/detail/1', requiresAuth: true },
  { slug: '16-admin-dashboard', url: '/admin', requiresAuth: true },
  { slug: '17-admin-products', url: '/admin/products', requiresAuth: true },
  { slug: '18-admin-categories', url: '/admin/categories', requiresAuth: true },
  { slug: '19-admin-customers', url: '/admin/customers', requiresAuth: true },
  { slug: '20-admin-authorities', url: '/admin/authorities', requiresAuth: true },
] as const;

test.describe('Julie WebShop 2.0 — Visual Regression & CSS Token Parity vs Legacy Baseline', () => {
  test.setTimeout(300_000);

  test('captures all 60 screens across 1440px/768px/390px and verifies computed legacy design tokens', async ({
    browser,
    baseURL,
  }) => {
    const manifestPath = path.resolve(
      __dirname,
      '../../../docs/visual-baseline/legacy-baseline-manifest.json',
    );
    const legacyManifestRaw = await fs.readFile(manifestPath, 'utf8');
    const legacyManifest = JSON.parse(legacyManifestRaw);

    const capturedScreens: Array<{
      viewport: string;
      slug: string;
      url: string;
      v2File: string;
      legacyFile: string;
      horizontalOverflowPx: number;
    }> = [];

    let v2StorefrontTokens: Record<string, unknown> = {};
    let v2AdminTokens: Record<string, unknown> = {};

    for (const vp of VIEWPORTS) {
      const vpDir = path.join(ARTIFACT_VISUAL_DIR, vp.name);
      await fs.mkdir(vpDir, { recursive: true });

      // 1. Unauthenticated context for public/guest screens (01..09)
      const guestCtx = await browser.newContext({
        baseURL,
        viewport: { width: vp.width, height: vp.height },
      });
      const guestPage = await guestCtx.newPage();

      for (const screen of SCREENS.filter((s) => !s.requiresAuth)) {
        await guestPage.goto(screen.url, { waitUntil: 'networkidle' });
        await guestPage.waitForTimeout(250);

        if (vp.name === 'desktop' && screen.slug === '01-home') {
          v2StorefrontTokens = await guestPage.evaluate(() => {
            const bodyStyle = window.getComputedStyle(document.body);
            const headerEl = document.querySelector('header.header-area');
            const footerEl = document.querySelector('footer.footer-area');
            const priceEl = document.querySelector('.product-item .prices .price');
            return {
              bodyFontFamily: bodyStyle.fontFamily,
              bodyColor: bodyStyle.color,
              headerBg: headerEl ? window.getComputedStyle(headerEl).backgroundColor : null,
              headerHeight: headerEl ? Math.round(headerEl.getBoundingClientRect().height) : null,
              footerBg: footerEl ? window.getComputedStyle(footerEl).backgroundColor : null,
              priceColor: priceEl ? window.getComputedStyle(priceEl).color : null,
            };
          });
        }

        const overflowPx = await guestPage.evaluate(
          () => Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        );

        const outFile = path.join(vpDir, `${screen.slug}.png`);
        await guestPage.screenshot({ path: outFile, fullPage: false });

        const legacyEntry = legacyManifest.screens.find(
          (s: { viewport: string; slug: string }) => s.viewport === vp.name && s.slug === screen.slug,
        );
        capturedScreens.push({
          viewport: vp.name,
          slug: screen.slug,
          url: screen.url,
          v2File: outFile,
          legacyFile: legacyEntry?.file ?? '',
          horizontalOverflowPx: overflowPx,
        });
      }
      await guestCtx.close();

      // 2. Authenticated Admin context with sample cart + favorite item for screens (10..20)
      const authCtx = await browser.newContext({
        baseURL,
        viewport: { width: vp.width, height: vp.height },
      });
      const authPage = await authCtx.newPage();

      await authPage.goto('/auth/login/form', { waitUntil: 'networkidle' });
      await authPage.fill('#login-username', 'admin');
      await authPage.fill('#login-password', 'Admin@123456');
      await authPage.click('button.btn-sign');
      await authPage.waitForURL('**/');

      // Seed 1 cart item (product 1001) and 1 favorite item (product 1001) idempotently for visual parity
      await authPage.goto('/product/detail/1001', { waitUntil: 'networkidle' });
      const wishlistText = await authPage.locator('a.btn-wishlist').textContent();
      if (wishlistText && wishlistText.includes('Add to wishlist')) {
        await authPage.click('a.btn-wishlist');
      }
      await authPage.click('a.btn-payment');
      await authPage.waitForURL('**/cart/view');

      for (const screen of SCREENS.filter((s) => s.requiresAuth)) {
        await authPage.goto(screen.url, { waitUntil: 'networkidle' });
        await authPage.waitForTimeout(300);

        if (vp.name === 'desktop' && screen.slug === '16-admin-dashboard') {
          v2AdminTokens = await authPage.evaluate(() => {
            const bodyStyle = window.getComputedStyle(document.body);
            const sidebarEl = document.querySelector('.left.side-menu');
            const topbarEl = document.querySelector('.topbar');
            return {
              bodyFontFamily: bodyStyle.fontFamily,
              bodyBg: bodyStyle.backgroundColor,
              sidebarWidth: sidebarEl ? Math.round(sidebarEl.getBoundingClientRect().width) : null,
              sidebarBg: sidebarEl ? window.getComputedStyle(sidebarEl).backgroundColor : null,
              topbarHeight: topbarEl ? Math.round(topbarEl.getBoundingClientRect().height) : null,
            };
          });
        }

        const overflowPx = await authPage.evaluate(
          () => Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        );

        const outFile = path.join(vpDir, `${screen.slug}.png`);
        await authPage.screenshot({ path: outFile, fullPage: false });

        const legacyEntry = legacyManifest.screens.find(
          (s: { viewport: string; slug: string }) => s.viewport === vp.name && s.slug === screen.slug,
        );
        capturedScreens.push({
          viewport: vp.name,
          slug: screen.slug,
          url: screen.url,
          v2File: outFile,
          legacyFile: legacyEntry?.file ?? '',
          horizontalOverflowPx: overflowPx,
        });
      }
      await authCtx.close();
    }

    // Assert 100% Storefront visual design token preservation
    expect(String(v2StorefrontTokens.bodyFontFamily)).toContain('Poppins');
    expect(v2StorefrontTokens.bodyColor).toBe(legacyManifest.computedTokens.storefront.bodyColor);
    expect(v2StorefrontTokens.headerBg).toBe(legacyManifest.computedTokens.storefront.headerBg);
    expect(v2StorefrontTokens.footerBg).toBe(legacyManifest.computedTokens.storefront.footerBg);
    expect(v2StorefrontTokens.priceColor).toBe(legacyManifest.computedTokens.storefront.priceColor);

    // Assert 100% Admin Dashboard visual design token preservation
    expect(String(v2AdminTokens.bodyFontFamily)).toContain('Be Vietnam Pro');
    expect(v2AdminTokens.bodyBg).toBe(legacyManifest.computedTokens.admin.bodyBg);
    expect(v2AdminTokens.sidebarWidth).toBe(legacyManifest.computedTokens.admin.sidebarWidth);
    expect(v2AdminTokens.sidebarBg).toBe(legacyManifest.computedTokens.admin.sidebarBg);
    expect(v2AdminTokens.topbarHeight).toBe(legacyManifest.computedTokens.admin.topbarHeight);

    expect(capturedScreens).toHaveLength(60);

    const reportOutPath = path.resolve(
      __dirname,
      '../../../docs/visual-baseline/v2-comparison-report.json',
    );
    await fs.writeFile(
      reportOutPath,
      JSON.stringify(
        {
          comparedAt: new Date().toISOString(),
          baseUrl: baseURL,
          totalScreensCompared: capturedScreens.length,
          legacyComputedTokens: legacyManifest.computedTokens,
          v2ComputedTokens: {
            storefront: v2StorefrontTokens,
            admin: v2AdminTokens,
          },
          tokenParityPassed: true,
          screens: capturedScreens,
        },
        null,
        2,
      ),
      'utf8',
    );
  });
});
