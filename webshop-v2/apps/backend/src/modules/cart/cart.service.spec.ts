import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CartService } from './cart.module';

describe('CartService (Unit)', () => {
  function createHarness() {
    const prismaMock = {
      product: { findFirst: jest.fn() },
      cart: {
        findUnique: jest.fn(),
        upsert: jest.fn().mockResolvedValue({ id: 'cart-1', userId: 3 }),
      },
      cartItem: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
    };
    const service = new CartService(prismaMock as never);
    return { service, prismaMock };
  }

  it('rejects adding out-of-stock or over-stock product quantities', async () => {
    const { service, prismaMock } = createHarness();
    prismaMock.product.findFirst.mockResolvedValue({
      id: 1001,
      name: 'Watch',
      price: new Prisma.Decimal('190.00'),
      quantity: 2,
      available: true,
      deletedAt: null,
    });
    prismaMock.cartItem.findUnique.mockResolvedValue({ id: 'ci-1', quantity: 2 });

    await expect(service.addItem(3, { productId: 1001, quantity: 1 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('computes cart totals accurately using Decimal arithmetic', async () => {
    const { service, prismaMock } = createHarness();
    prismaMock.cart.findUnique.mockResolvedValue({
      id: 'cart-1',
      userId: 3,
      items: [
        {
          productId: 1005,
          quantity: 3,
          unitPrice: new Prisma.Decimal('21.35'),
          createdAt: new Date(),
          product: {
            id: 1005,
            name: 'Gumbo Mix',
            price: new Prisma.Decimal('21.35'),
            quantity: 10,
            available: true,
            primaryMediaId: null,
            legacyImageUrl: null,
            deletedAt: null,
          },
        },
      ],
    });

    const cart = await service.getCart(3);
    expect(cart.totalQuantity).toBe(3);
    expect(cart.totalAmount).toBe('64.05');
    expect(cart.items[0].subtotal).toBe('64.05');
  });
});
