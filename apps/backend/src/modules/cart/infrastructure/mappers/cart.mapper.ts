import { Prisma } from '@prisma/client';
import { CartDto, CartItemDto } from '@webshop/contracts';
import { resolveProductImageUrls } from '../../../products/infrastructure/mappers/product.mapper';

export type CartWithItemsPayload = Prisma.CartGetPayload<{
    include: {
        items: {
            include: {
                product: true;
            };
        };
    };
}>;

export function toEmptyCartDto(): CartDto {
    return {
        items: [],
        totalQuantity: 0,
        totalAmount: '0.00',
        totalAmountNumber: 0,
        currency: 'USD',
    };
}

export function toCartDto(cart: CartWithItemsPayload | null): CartDto {
    if (!cart || cart.items.length === 0) {
        return toEmptyCartDto();
    }

    let totalQuantity = 0;
    let totalDecimal = new Prisma.Decimal(0);
    const items: CartItemDto[] = [];

    for (const row of cart.items) {
        if (row.product.deletedAt) {
            continue;
        }
        // Always reflect authoritative live catalog price in cart responses
        const currentUnitPrice = row.product.price;
        const lineSubtotal = currentUnitPrice.mul(row.quantity);
        totalQuantity += row.quantity;
        totalDecimal = totalDecimal.add(lineSubtotal);

        const { imageUrl, thumbnailUrl } = resolveProductImageUrls(row.product);
        items.push({
            productId: row.productId,
            quantity: row.quantity,
            unitPrice: currentUnitPrice.toFixed(2),
            unitPriceNumber: Number(currentUnitPrice.toFixed(2)),
            subtotal: lineSubtotal.toFixed(2),
            subtotalNumber: Number(lineSubtotal.toFixed(2)),
            addedAt: row.createdAt.toISOString(),
            product: {
                id: row.product.id,
                name: row.product.name,
                imageUrl,
                thumbnailUrl,
                price: currentUnitPrice.toFixed(2),
                priceNumber: Number(currentUnitPrice.toFixed(2)),
                quantity: row.product.quantity,
                available: row.product.available,
            },
        });
    }

    const totalStr = totalDecimal.toFixed(2);
    return {
        items,
        totalQuantity,
        totalAmount: totalStr,
        totalAmountNumber: Number(totalStr),
        currency: 'USD',
    };
}
