import { Prisma } from '@prisma/client';
import { ProductDto } from '@webshop/contracts';

export type ProductWithCategory = Prisma.ProductGetPayload<{
    include: {
        category: true;
    };
}>;

export function resolveProductImageUrls(product: {
    primaryMediaId: string | null;
    legacyImageUrl: string | null;
}): { imageUrl: string; thumbnailUrl: string } {
    if (product.primaryMediaId) {
        return {
            imageUrl: `/api/v1/media/${product.primaryMediaId}?variant=detail`,
            thumbnailUrl: `/api/v1/media/${product.primaryMediaId}?variant=thumbnail`,
        };
    }
    if (product.legacyImageUrl && product.legacyImageUrl.startsWith('/')) {
        return {
            imageUrl: product.legacyImageUrl,
            thumbnailUrl: product.legacyImageUrl,
        };
    }
    return {
        imageUrl: '/assets/img/logo.png',
        thumbnailUrl: '/assets/img/logo.png',
    };
}

export interface ProductReviewAggregate {
    averageRating: number;
    reviewCount: number;
}

export function toProductDto(
    product: ProductWithCategory,
    reviewStats?: ProductReviewAggregate,
): ProductDto {
    const { imageUrl, thumbnailUrl } = resolveProductImageUrls(product);
    const priceStr = product.price.toFixed(2);
    return {
        id: product.id,
        name: product.name,
        price: priceStr,
        priceNumber: Number(priceStr),
        currency: product.currency,
        quantity: product.quantity,
        available: product.available,
        imageUrl,
        thumbnailUrl,
        primaryMediaId: product.primaryMediaId,
        categoryId: product.categoryId,
        category: {
            id: product.category.id,
            name: product.category.name,
            note: product.category.note,
            description: product.category.description,
        },
        averageRating: reviewStats ? reviewStats.averageRating : 0,
        reviewCount: reviewStats ? reviewStats.reviewCount : 0,
        createDate: product.createDate.toISOString().slice(0, 10),
        deletedAt: product.deletedAt ? product.deletedAt.toISOString() : null,
        createdAt: product.createdAt.toISOString(),
        updatedAt: product.updatedAt.toISOString(),
    };
}
