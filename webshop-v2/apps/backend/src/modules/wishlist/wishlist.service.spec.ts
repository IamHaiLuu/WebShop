import { WishlistService } from './wishlist.module';

describe('WishlistService (Unit)', () => {
  it('toggles wishlist state cleanly (adds when absent, removes when present)', async () => {
    const prismaMock = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 1001, deletedAt: null }),
      },
      wishlistItem: {
        findUnique: jest.fn(),
        upsert: jest.fn().mockResolvedValue({ id: 'w1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const service = new WishlistService(prismaMock as never);

    prismaMock.wishlistItem.findUnique.mockResolvedValueOnce(null);
    const added = await service.toggle(3, 1001);
    expect(added.isFavorite).toBe(true);
    expect(prismaMock.wishlistItem.upsert).toHaveBeenCalledTimes(1);

    prismaMock.wishlistItem.findUnique.mockResolvedValueOnce({ id: 'w1', userId: 3, productId: 1001 });
    const removed = await service.toggle(3, 1001);
    expect(removed.isFavorite).toBe(false);
    expect(prismaMock.wishlistItem.deleteMany).toHaveBeenCalledWith({
      where: { userId: 3, productId: 1001 },
    });
  });
});
