import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

interface SessionClient {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
}

async function createSessionClient(app: INestApplication): Promise<SessionClient> {
  const agent = request.agent(app.getHttpServer());
  const meRes = await agent.get('/api/v1/auth/me').expect(200);
  return {
    agent,
    csrfToken: meRes.body.data.csrfToken as string,
  };
}

async function loginSessionClient(
  app: INestApplication,
  username: string,
  password: string,
): Promise<SessionClient> {
  const client = await createSessionClient(app);
  const loginRes = await client.agent
    .post('/api/v1/auth/login')
    .set('X-CSRF-Token', client.csrfToken)
    .send({ username, password })
    .expect(200);

  return {
    agent: client.agent,
    csrfToken: loginRes.body.data.csrfToken as string,
  };
}

describe('WebShop 2.0 Backend Integration & Security Edge Cases (PostgreSQL + Redis + Garage)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const createdProductIds: number[] = [];
  const createdUserIds: number[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Clean up test-only orders/products/users while leaving seeded demo data intact
    if (prisma) {
      if (createdUserIds.length > 0) {
        const testOrders = await prisma.order.findMany({
          where: { userId: { in: createdUserIds } },
          select: { id: true },
        });
        const orderIds = testOrders.map((o) => o.id);
        if (orderIds.length > 0) {
          await prisma.inventoryTransaction.deleteMany({ where: { orderId: { in: orderIds } } });
          await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
          await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
          await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
        }
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdProductIds.length > 0) {
        await prisma.inventoryTransaction.deleteMany({
          where: { productId: { in: createdProductIds } },
        });
        await prisma.productImage.deleteMany({
          where: { productId: { in: createdProductIds } },
        });
        await prisma.product.deleteMany({
          where: { id: { in: createdProductIds } },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('1. verifies PostgreSQL, Redis, and Garage Object Storage health', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.services).toEqual({
      postgres: 'up',
      redis: 'up',
      garage: 'up',
    });
  });

  it('2. enforces CSRF protection, registers two test customers, and enforces RBAC on Admin endpoints', async () => {
    const suffix = Date.now().toString().slice(-6);
    const userAName = `e2e_cust_a_${suffix}`;
    const userBName = `e2e_cust_b_${suffix}`;

    // Missing CSRF header -> 403 Forbidden
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'Admin@123456' })
      .expect(403);

    const guestA = await createSessionClient(app);
    const regA = await guestA.agent
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', guestA.csrfToken)
      .send({
        username: userAName,
        password: 'TestUser@123456',
        fullname: 'Test Customer A',
        email: `${userAName}@test.local`,
      })
      .expect(201);

    expect(regA.body.data.user.passwordHash).toBeUndefined();
    createdUserIds.push(regA.body.data.user.id);

    const guestB = await createSessionClient(app);
    const regB = await guestB.agent
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', guestB.csrfToken)
      .send({
        username: userBName,
        password: 'TestUser@123456',
        fullname: 'Test Customer B',
        email: `${userBName}@test.local`,
      })
      .expect(201);
    createdUserIds.push(regB.body.data.user.id);

    const custAClient = await loginSessionClient(app, userAName, 'TestUser@123456');

    // Customer trying to access Admin endpoints -> 403 Forbidden
    await custAClient.agent.get('/api/v1/dashboard/summary').expect(403);
    await custAClient.agent.get('/api/v1/users').expect(403);
    await custAClient.agent
      .post('/api/v1/products')
      .set('X-CSRF-Token', custAClient.csrfToken)
      .send({ name: 'Hack Product', price: 1, categoryId: '1000' })
      .expect(403);
  });

  it('3. uploads & deduplicates WebP images in Garage via Sharp, rejects spoofed non-images, and searches Vietnamese without accents', async () => {
    const admin = await loginSessionClient(app, 'admin', 'Admin@123456');

    // Reject spoofed file
    await admin.agent
      .post('/api/v1/media/upload?purpose=PRODUCT')
      .set('X-CSRF-Token', admin.csrfToken)
      .attach('file', Buffer.from('not-an-image-payload'), {
        filename: 'exploit.png',
        contentType: 'image/png',
      })
      .expect(400);

    // Valid PNG -> Sharp WebP upload + SHA-256 deduplication
    const pngBuf = await sharp({
      create: {
        width: 900,
        height: 600,
        channels: 3,
        background: { r: 247, g: 107, b: 106 },
      },
    })
      .png()
      .toBuffer();

    const up1 = await admin.agent
      .post('/api/v1/media/upload?purpose=PRODUCT')
      .set('X-CSRF-Token', admin.csrfToken)
      .attach('file', pngBuf, { filename: 'julie-bag.png', contentType: 'image/png' })
      .expect(201);

    const mediaId = up1.body.data.id as string;
    expect(up1.body.data.mimeType).toBe('image/webp');
    expect(up1.body.data.width).toBe(900);

    // Duplicate upload returns identical deduplicated media ID
    const up2 = await admin.agent
      .post('/api/v1/media/upload?purpose=PRODUCT')
      .set('X-CSRF-Token', admin.csrfToken)
      .attach('file', pngBuf, { filename: 'julie-bag-copy.png', contentType: 'image/png' })
      .expect(201);
    expect(up2.body.data.id).toBe(mediaId);

    // Stream thumbnail WebP from Garage & verify dimensions <= 400px
    const thumbRes = await request(app.getHttpServer())
      .get(`/api/v1/media/${mediaId}?variant=thumbnail`)
      .buffer(true)
      .expect(200);
    expect(thumbRes.headers['content-type']).toBe('image/webp');
    const thumbMeta = await sharp(thumbRes.body as Buffer).metadata();
    expect(thumbMeta.width).toBe(400);

    // Vietnamese accent-insensitive search finds "Đồng hồ Julie Classic Gold"
    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/products?keyword=dong+ho+julie')
      .expect(200);
    expect(searchRes.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(searchRes.body.data.items[0].name).toContain('Đồng hồ');
  });

  it('4. prevents concurrent last-item overselling, detects pre-checkout price changes, blocks IDOR, and updates Dashboard revenue accurately', async () => {
    const admin = await loginSessionClient(app, 'admin', 'Admin@123456');

    const [userARow, userBRow] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: createdUserIds[0] } }),
      prisma.user.findUniqueOrThrow({ where: { id: createdUserIds[1] } }),
    ]);

    const custA = await loginSessionClient(app, userARow.username, 'TestUser@123456');
    const custB = await loginSessionClient(app, userBRow.username, 'TestUser@123456');

    // Create limited-edition product with stock quantity = 1
    const prodRes = await admin.agent
      .post('/api/v1/products')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Đồng hồ Phiên Bản Giới Hạn E2E',
        price: 50,
        quantity: 1,
        categoryId: '1000',
        available: true,
      })
      .expect(201);

    const limitedProductId = prodRes.body.data.id as number;
    createdProductIds.push(limitedProductId);

    // Both Customer A and Customer B add the last 1 item to their carts
    await custA.agent
      .post('/api/v1/cart/items')
      .set('X-CSRF-Token', custA.csrfToken)
      .send({ productId: limitedProductId, quantity: 1 })
      .expect(201);

    await custB.agent
      .post('/api/v1/cart/items')
      .set('X-CSRF-Token', custB.csrfToken)
      .send({ productId: limitedProductId, quantity: 1 })
      .expect(201);

    // Simultaneous checkout race for the single remaining item!
    const [raceA, raceB] = await Promise.all([
      custA.agent
        .post('/api/v1/orders/checkout')
        .set('X-CSRF-Token', custA.csrfToken)
        .send({ address: '123 Đường Nguyễn Trãi, Hà Nội' }),
      custB.agent
        .post('/api/v1/orders/checkout')
        .set('X-CSRF-Token', custB.csrfToken)
        .send({ address: '456 Đường Trần Phú, Hà Nội' }),
    ]);

    const statuses = [raceA.status, raceB.status].sort();
    expect(statuses).toEqual([201, 400]);

    const afterProd = await prisma.product.findUniqueOrThrow({ where: { id: limitedProductId } });
    expect(afterProd.quantity).toBe(0);

    const winnerRes = raceA.status === 201 ? raceA : raceB;
    const winnerClient = raceA.status === 201 ? custA : custB;
    const loserClient = raceA.status === 201 ? custB : custA;

    const winningOrderId = winnerRes.body.data.order.id as number;
    const paymentUrl = winnerRes.body.data.paymentUrl as string;
    const txnRef = new URL(paymentUrl, 'http://localhost').searchParams.get('txnRef')!;

    // IDOR check: loser customer MUST NOT be able to view winner customer's order!
    await loserClient.agent.get(`/api/v1/orders/${winningOrderId}`).expect(403);

    // Record Dashboard revenue BEFORE payment
    const dashBefore = await admin.agent.get('/api/v1/dashboard/summary').expect(200);
    const revBefore = dashBefore.body.data.revenueUsdNumber as number;

    // Complete Mock Payment -> PAID
    const payRes = await winnerClient.agent
      .post(`/api/v1/payments/mock/${txnRef}/complete`)
      .set('X-CSRF-Token', winnerClient.csrfToken)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    expect(payRes.body.data.status).toBe('PAID');

    // Duplicate payment completion call -> Idempotent (alreadyProcessed = true)!
    const dupPayRes = await winnerClient.agent
      .post(`/api/v1/payments/mock/${txnRef}/complete`)
      .set('X-CSRF-Token', winnerClient.csrfToken)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    expect(dupPayRes.body.data.alreadyProcessed).toBe(true);

    // Dashboard revenue MUST increase by exactly $50.00!
    const dashAfter = await admin.agent.get('/api/v1/dashboard/summary').expect(200);
    const revAfter = dashAfter.body.data.revenueUsdNumber as number;
    expect(Number((revAfter - revBefore).toFixed(2))).toBe(50);

    // Test Price Change Before Checkout + Failed Payment Stock Restoration
    await admin.agent
      .patch(`/api/v1/products/${limitedProductId}`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ quantity: 2, price: 50 })
      .expect(200);

    await loserClient.agent
      .patch(`/api/v1/cart/items/${limitedProductId}`)
      .set('X-CSRF-Token', loserClient.csrfToken)
      .send({ quantity: 1 })
      .expect(200);

    // Admin changes price from $50 -> $65 while item is in loserClient's cart
    await admin.agent
      .patch(`/api/v1/products/${limitedProductId}`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ price: 65 })
      .expect(200);

    // First checkout attempt alerts 409 Conflict due to price change
    await loserClient.agent
      .post('/api/v1/orders/checkout')
      .set('X-CSRF-Token', loserClient.csrfToken)
      .send({ address: '456 Đường Trần Phú, Hà Nội' })
      .expect(409);

    // Confirmed retry succeeds at $65 and reserves 1 unit (leaving stock = 1)
    const secondCheckout = await loserClient.agent
      .post('/api/v1/orders/checkout')
      .set('X-CSRF-Token', loserClient.csrfToken)
      .send({ address: '456 Đường Trần Phú, Hà Nội', confirmPriceChange: true })
      .expect(201);
    expect(secondCheckout.body.data.order.totalAmount).toBe('65.00');

    const secondTxnRef = new URL(
      secondCheckout.body.data.paymentUrl as string,
      'http://localhost',
    ).searchParams.get('txnRef')!;

    // Simulate FAILED payment -> reserved stock MUST be restored back to 2!
    await loserClient.agent
      .post(`/api/v1/payments/mock/${secondTxnRef}/complete`)
      .set('X-CSRF-Token', loserClient.csrfToken)
      .send({ outcome: 'FAILED' })
      .expect(200);

    const restoredProd = await prisma.product.findUniqueOrThrow({ where: { id: limitedProductId } });
    expect(restoredProd.quantity).toBe(2);
  });
});
