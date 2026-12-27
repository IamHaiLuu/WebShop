import { Prisma } from '@prisma/client';
import { ProductsService } from './products.module';
import { RoleCode } from '@webshop/contracts';

describe('ProductsService (Unit)', () => {
  function createHarness() {
    const prismaMock = {
      product: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1031,
            name: 'Đồng hồ Julie Classic Gold',
            normalizedName: 'dong ho julie classic gold',
            price: new Prisma.Decimal('129.00'),
            currency: 'USD',
            quantity: 18,
            available: true,
            categoryId: '1000',
            primaryMediaId: '11111111-1111-1111-1111-111111111111',
            legacyImageUrl: null,
            createDate: new Date('2025-06-24'),
            createdAt: new Date('2025-06-24'),
            updatedAt: new Date('2025-06-24'),
            category: {
              id: '1000',
              name: 'Đồng hồ đeo tay',
              note: 'Đồng hồ',
              description: 'Đồng hồ đeo tay chất lượng cao',
            },
          },
        ]),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      category: {
        findFirst: jest.fn(),
      },
      cartItem: {
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const redisMock = {
      getJson: jest.fn().mockResolvedValue(null),
      setJson: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
      invalidateByPrefix: jest.fn().mockResolvedValue(0),
    };

    const auditMock = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductsService(
      prismaMock as never,
      redisMock as never,
      auditMock as never,
    );

    return { service, prismaMock, redisMock };
  }

  it('normalizes Vietnamese diacritics on search and populates Redis Cache-Aside', async () => {
    const { service, prismaMock, redisMock } = createHarness();

    const res = await service.findAll({ keyword: 'Đồng Hồ', page: 1, limit: 10 });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].name).toBe('Đồng hồ Julie Classic Gold');
    expect(res.items[0].price).toBe('129.00');
    expect(res.items[0].thumbnailUrl).toContain('variant=thumbnail');

    const calledWhere = prismaMock.product.findMany.mock.calls[0][0].where;
    expect(calledWhere.OR[0].normalizedName.contains).toBe('dong ho');
    expect(redisMock.setJson).toHaveBeenCalledTimes(1);
  });

  it('soft-deletes product and cleans active cart items without destroying order history', async () => {
    const { service, prismaMock, redisMock } = createHarness();
    prismaMock.product.findFirst.mockResolvedValue({ id: 1031, name: 'Đồng hồ Julie Classic Gold' });
    prismaMock.$transaction.mockResolvedValue([{}, {}]);

    const res = await service.softDelete(1031, {
      sessionId: 's1',
      userId: 1,
      username: 'admin',
      email: 'admin@webshop.local',
      fullname: 'Admin',
      roles: [RoleCode.ADMIN],
      csrfToken: 'csrf',
    });

    expect(res.deleted).toBe(true);
    expect(prismaMock.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1031 },
        data: expect.objectContaining({ available: false }),
      }),
    );
    expect(prismaMock.cartItem.deleteMany).toHaveBeenCalledWith({ where: { productId: 1031 } });
    expect(redisMock.invalidateByPrefix).toHaveBeenCalled();
  });
});
