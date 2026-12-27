import { Coupon } from '@prisma/client';
import { CouponDiscountType, CouponDto } from '@webshop/contracts';

export function toCouponDto(coupon: Coupon): CouponDto {
    const discountValueStr = coupon.discountValue.toFixed(2);
    const minOrderStr = coupon.minOrderUsd.toFixed(2);
    const maxDiscountStr = coupon.maxDiscountUsd ? coupon.maxDiscountUsd.toFixed(2) : null;

    return {
        id: coupon.id,
        code: coupon.code,
        description: coupon.description,
        discountType: coupon.discountType as unknown as CouponDiscountType,
        discountValue: discountValueStr,
        discountValueNumber: Number(discountValueStr),
        minOrderUsd: minOrderStr,
        minOrderUsdNumber: Number(minOrderStr),
        maxDiscountUsd: maxDiscountStr,
        maxDiscountUsdNumber: maxDiscountStr ? Number(maxDiscountStr) : null,
        usageLimit: coupon.usageLimit,
        usedCount: coupon.usedCount,
        isActive: coupon.isActive,
        startsAt: coupon.startsAt ? coupon.startsAt.toISOString() : null,
        expiresAt: coupon.expiresAt ? coupon.expiresAt.toISOString() : null,
        createdAt: coupon.createdAt.toISOString(),
        updatedAt: coupon.updatedAt.toISOString(),
    };
}
