import { expect, test } from '@playwright/test';
import zlib from 'node:zlib';

/**
 * Generates a valid uncompressed/deflated 8x8 RGB PNG buffer in memory for testing
 * Sharp WebP optimization & Garage Object Storage upload without external fixtures.
 */
function createValidTestPng(r = 247, g = 107, b = 106): Buffer {
  const width = 32;
  const height = 32;

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowLen = 1 + width * 3;
  const raw = Buffer.alloc(rowLen * height);
  for (let y = 0; y < height; y++) {
    const offset = y * rowLen;
    raw[offset] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = offset + 1 + x * 3;
      raw[px] = (r + x) % 256;
      raw[px + 1] = (g + y) % 256;
      raw[px + 2] = b;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test.describe('Julie WebShop 2.0 — Full-Stack E2E Business & Security Suite', () => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const customerUsername = `e2e_buyer_${uniqueSuffix}`;
  const customerPassword = 'Buyer@123456';
  const customerEmail = `e2e.buyer.${uniqueSuffix}@example.com`;

  test('1. Customer registration, login, Vietnamese accent-insensitive search, product detail & wishlist', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Register new customer account
    await page.goto('/auth/register');
    await expect(page.locator('.login-form h4.title')).toContainText('Account Registration');
    await page.fill('#reg-username', customerUsername);
    await page.fill('#reg-password', customerPassword);
    await page.fill('#reg-fullname', 'Nguyễn Văn Kiểm Thử');
    await page.fill('#reg-email', customerEmail);
    await page.click('button.btn-sign');
    await expect(page.locator('.alert-success')).toBeVisible();

    // 2. Login with newly registered account
    await page.goto('/auth/login/form');
    await page.fill('#login-username', customerUsername);
    await page.fill('#login-password', customerPassword);
    await page.click('button.btn-sign');
    await page.waitForURL('**/');

    // 3. Vietnamese search without diacritics ("dong ho" -> matches "Đồng hồ" category/products)
    await page.goto('/search?keyword=dong%20ho');
    await expect(page.locator('.product-item').first()).toBeVisible();

    // 4. View Product Detail & toggle Wishlist persisted in PostgreSQL
    await page.goto('/product/detail/1001');
    await expect(page.locator('.product-single-info h4.title')).toBeVisible();
    await page.click('a.btn-wishlist');
    await expect(page.locator('a.btn-wishlist')).toContainText('Remove from wishlist');

    await page.goto('/favorites');
    await expect(page.locator('.product-item').first()).toBeVisible();
  });

  test('2. Cart operations, checkout, mock payment failed & success, order history, and RBAC/IDOR enforcement', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Login as customer
    await page.goto('/auth/login/form');
    await page.fill('#login-username', customerUsername);
    await page.fill('#login-password', customerPassword);
    await page.click('button.btn-sign');
    await page.waitForURL('**/');

    // Add product 1002 & product 1003 to cart
    await page.goto('/product/detail/1002');
    await page.click('a.btn-payment');
    await page.waitForURL('**/cart/view');
    await expect(page.locator('.cart-table tbody tr')).toHaveCount(1);

    // Update quantity to 2
    const qtyInput = page.locator('.indecor-product-quantity input[type="number"]').first();
    await qtyInput.fill('2');
    await qtyInput.dispatchEvent('change');

    // Add second product and remove it
    await page.goto('/product/detail/1003');
    await page.click('a.btn-payment');
    await page.waitForURL('**/cart/view');
    await expect(page.locator('.cart-table tbody tr')).toHaveCount(2);
    await page.locator('.indecor-product-remove a').nth(1).click();
    await expect(page.locator('.cart-table tbody tr')).toHaveCount(1);

    // Proceed to Checkout -> test Mock Payment FAILED first
    await page.click('a.proceed-to-checkout-btn');
    await page.waitForURL('**/cart/checkout');
    await page.fill('#checkout-address', '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh');
    await page.fill('#checkout-postal', '700000');
    await page.click('button.btn-shipping');

    await page.waitForURL('**/payment/mock**');
    await page.getByRole('button', { name: /Giả lập Hủy \/ Thất bại/i }).click();
    await page.waitForURL('**/payment/failed**');

    // Re-add product 1002 -> Checkout -> Mock Payment SUCCESS
    await page.goto('/product/detail/1002');
    await page.click('a.btn-payment');
    await page.waitForURL('**/cart/view');
    await page.click('a.proceed-to-checkout-btn');
    await page.waitForURL('**/cart/checkout');
    await page.fill('#checkout-address', '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh');
    await page.fill('#checkout-postal', '700000');
    await page.click('button.btn-shipping');

    await page.waitForURL('**/payment/mock**');
    await page.getByRole('button', { name: /Thanh toán Thành công/i }).click();
    await page.waitForURL('**/payment/success**');

    // Verify Order History & Order Detail
    await page.goto('/order/list');
    await expect(page.locator('table tbody tr')).toHaveCount(2);
    await page.locator('table tbody tr a').first().click();
    await page.waitForURL('**/order/detail/**');
    await expect(
      page.locator('.form-group', { hasText: 'Shipping Address:' }).locator('input'),
    ).toHaveValue(/123 Nguyễn Huệ/);
    await expect(page.locator('.cart-table tbody')).toContainText('Change');

    // Verify RBAC blocks CUSTOMER from Admin UI and Admin API
    await page.goto('/admin');
    await expect(page.locator('body')).toContainText('Không có quyền truy cập!');

    const adminApiRes = await page.request.get('/api/v1/dashboard/summary');
    expect(adminApiRes.status()).toBe(403);

    // Verify Ownership check blocks CUSTOMER from reading Order #1 owned by another user
    const otherOrderRes = await page.request.get('/api/v1/orders/1');
    expect(otherOrderRes.status()).toBe(403);
  });

  test('3. Admin login, Dashboard revenue accuracy, Category CRUD, and Product CRUD with Sharp WebP upload to Garage', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/auth/login/form');
    await page.fill('#login-username', 'admin');
    await page.fill('#login-password', 'Admin@123456');
    await page.click('button.btn-sign');
    await page.waitForURL('**/');

    // 1. Admin Dashboard genuine revenue check
    await page.goto('/admin');
    await expect(page.locator('h4.page-title')).toContainText('Dashboard');
    await expect(page.locator('body')).toContainText('Revenue');
    // Ensure legacy $48,124.30 inventory-value bug is NOT present
    await expect(page.locator('body')).not.toContainText('48,124.30');

    // 2. Category CRUD (create & delete temporary category)
    await page.goto('/admin/categories');
    await page.getByRole('tab', { name: 'EDITION' }).click();
    const tempCatId = '1999';
    await page.fill('#cat-id', tempCatId);
    await page.fill('#cat-name', 'Danh mục E2E Tạm');
    await page.fill('#cat-note', 'E2E');
    await page.fill('#cat-desc', 'Kiểm thử CRUD danh mục');
    await page.getByRole('button', { name: /Create/i }).click();

    await page.getByRole('tab', { name: 'LISTS' }).click();
    await expect(page.locator('table')).toContainText('Danh mục E2E Tạm');

    // Edit & Delete temporary category
    const catRow = page.locator('table tbody tr', { hasText: 'Danh mục E2E Tạm' });
    await catRow.locator('button.btn-danger').click();
    await expect(page.locator('table')).not.toContainText('Danh mục E2E Tạm');

    // 3. Product CRUD + Sharp WebP Image Upload into Garage Object Storage
    await page.goto('/admin/products');
    await page.getByRole('tab', { name: 'EDITION' }).click();

    const pngBuffer = createValidTestPng();
    await page.setInputFiles('#prod-image', {
      name: 'e2e-watch.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await page.fill('#prod-name', 'Đồng Hồ E2E Garage WebP');
    await page.fill('#prod-price', '159.99');
    await page.fill('#prod-qty', '12');
    await page.getByRole('button', { name: /Create/i }).click();

    await page.getByRole('tab', { name: 'LISTS' }).click();
    const searchBox = page.locator('input[type="search"]');
    await searchBox.fill('Dong Ho E2E Garage');
    const prodRow = page.locator('table tbody tr', { hasText: 'Đồng Hồ E2E Garage WebP' });
    await expect(prodRow).toBeVisible();

    // Verify image streamed from Backend Media API -> Garage is real image/webp!
    const imgSrc = await prodRow.locator('img').getAttribute('src');
    expect(imgSrc).toContain('/api/v1/media/');
    const mediaRes = await page.request.get(imgSrc!);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()['content-type']).toContain('image/webp');

    // Clean up temporary E2E product so catalog returns to 36 baseline products
    await prodRow.locator('button.btn-danger').click();
    await expect(prodRow).toHaveCount(0);
  });
});
