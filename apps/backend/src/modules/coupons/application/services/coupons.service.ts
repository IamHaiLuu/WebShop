import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { Coupon, CouponDiscountTypeEnum, Prisma } from '@prisma/client';
import { CouponDiscountType, CouponDto, CouponValidationResultDto } from '@webshop/contracts';
import { formatUsdPrice, usdToCents } from '@webshop/shared-utils';
import type { AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { CreateCouponDto, UpdateCouponDto } from '../dto/coupons.dto';
import { toCouponDto } from '../../infrastructure/mappers/coupon.mapper';

export function normalizeCouponCode(code: string): string {
    return code.trim().toUpperCase();
}

export function evaluateCouponEntity(
    coupon: Pick<
        Coupon,
        | 'code'
        | 'description'
        | 'discountType'
        | 'discountValue'
        | 'minOrderUsd'
        | 'maxDiscountUsd'
        | 'usageLimit'
        | 'usedCount'
        | 'isActive'
        | 'startsAt'
        | 'expiresAt'
    >,
    subtotalUsd: string | number,
    now = new Date(),
): CouponValidationResultDto {
    const subtotalCents = usdToCents(subtotalUsd);
    const minOrderCents = usdToCents(coupon.minOrderUsd.toFixed(2));

    if (!coupon.isActive) {
        return {
            valid: false,
            code: coupon.code,
            discountUsd: '0.00',
            message: `Mã giảm giá "${coupon.code}" hiện đang tạm ngưng hoạt động.`,
        };
    }

    if (coupon.startsAt && coupon.startsAt.getTime() > now.getTime()) {
        return {
            valid: false,
            code: coupon.code,
            discountUsd: '0.00',
            message: `Mã giảm giá "${coupon.code}" chưa đến thời gian áp dụng.`,
        };
    }

    if (coupon.expiresAt && coupon.expiresAt.getTime() < now.getTime()) {
        return {
            valid: false,
            code: coupon.code,
            discountUsd: '0.00',
            message: `Mã giảm giá "${coupon.code}" đã hết hạn sử dụng.`,
        };
    }

    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
        return {
            valid: false,
            code: coupon.code,
            discountUsd: '0.00',
            message: `Mã giảm giá "${coupon.code}" đã hết lượt sử dụng.`,
        };
    }

    if (subtotalCents < minOrderCents) {
        return {
            valid: false,
            code: coupon.code,
            discountUsd: '0.00',
            message: `Mã "${coupon.code}" áp dụng cho đơn hàng tối thiểu ${formatUsdPrice(coupon.minOrderUsd.toFixed(2))}.`,
        };
    }

    let discountCents = 0;
    if (coupon.discountType === CouponDiscountTypeEnum.PERCENT) {
        const pct = Number(coupon.discountValue.toFixed(2));
        discountCents = Math.round((subtotalCents * pct) / 100);
        if (coupon.maxDiscountUsd) {
            const capCents = usdToCents(coupon.maxDiscountUsd.toFixed(2));
            discountCents = Math.min(discountCents, capCents);
        }
    } else {
        discountCents = usdToCents(coupon.discountValue.toFixed(2));
    }

    discountCents = Math.min(subtotalCents, Math.max(0, discountCents));
    const discountUsd = (discountCents / 100).toFixed(2);

    return {
        valid: true,
        code: coupon.code,
        discountUsd,
        message: `Đã áp dụng mã ${coupon.code}: giảm ${formatUsdPrice(discountUsd)}`,
        coupon: {
            code: coupon.code,
            description: coupon.description,
            discountType: coupon.discountType as unknown as CouponDiscountType,
            discountValue: coupon.discountValue.toFixed(2),
            minOrderUsd: coupon.minOrderUsd.toFixed(2),
            maxDiscountUsd: coupon.maxDiscountUsd ? coupon.maxDiscountUsd.toFixed(2) : null,
        },
    };
}

@Injectable()
export class CouponsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly auditLogs: AuditLogsService,
    ) {}

    async validateForSubtotal(
        rawCode: string,
        subtotalUsd: string | number,
    ): Promise<CouponValidationResultDto> {
        const code = normalizeCouponCode(rawCode);
        if (!code) {
            return {
                valid: false,
                code: '',
                discountUsd: '0.00',
                message: 'Vui lòng nhập mã giảm giá.',
            };
        }

        const coupon = await this.prisma.coupon.findUnique({ where: { code } });
        if (!coupon) {
            return {
                valid: false,
                code,
                discountUsd: '0.00',
                message: `Mã giảm giá "${code}" không tồn tại.`,
            };
        }

        return evaluateCouponEntity(coupon, subtotalUsd);
    }

    async listAll(): Promise<CouponDto[]> {
        const rows = await this.prisma.coupon.findMany({
            orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
        });
        return rows.map(toCouponDto);
    }

    async create(
        dto: CreateCouponDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<CouponDto> {
        const code = normalizeCouponCode(dto.code);
        if (dto.discountType === CouponDiscountType.PERCENT && dto.discountValue > 100) {
            throw new BadRequestException('Mức giảm theo phần trăm không được vượt quá 100%.');
        }
        if (dto.startsAt && dto.expiresAt && new Date(dto.startsAt) >= new Date(dto.expiresAt)) {
            throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu.');
        }

        const existing = await this.prisma.coupon.findUnique({ where: { code } });
        if (existing) {
            throw new ConflictException(`Mã giảm giá "${code}" đã tồn tại.`);
        }

        const created = await this.prisma.coupon.create({
            data: {
                code,
                description: dto.description?.trim() ?? '',
                discountType: dto.discountType as unknown as CouponDiscountTypeEnum,
                discountValue: new Prisma.Decimal(dto.discountValue.toFixed(2)),
                minOrderUsd: new Prisma.Decimal((dto.minOrderUsd ?? 0).toFixed(2)),
                maxDiscountUsd:
                    dto.maxDiscountUsd != null
                        ? new Prisma.Decimal(dto.maxDiscountUsd.toFixed(2))
                        : null,
                usageLimit: dto.usageLimit ?? null,
                isActive: dto.isActive ?? true,
                startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
                expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
            },
        });

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'COUPON_CREATED',
            entityType: 'Coupon',
            entityId: created.id,
            metadata: {
                code: created.code,
                discountType: created.discountType,
                discountValue: created.discountValue.toFixed(2),
            },
            ipAddress,
        });

        return toCouponDto(created);
    }

    async update(
        id: string,
        dto: UpdateCouponDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<CouponDto> {
        const existing = await this.prisma.coupon.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy mã giảm giá.');
        }

        const nextType =
            (dto.discountType as unknown as CouponDiscountTypeEnum | undefined) ??
            existing.discountType;
        const nextValue =
            dto.discountValue !== undefined
                ? dto.discountValue
                : Number(existing.discountValue.toFixed(2));
        if (nextType === CouponDiscountTypeEnum.PERCENT && nextValue > 100) {
            throw new BadRequestException('Mức giảm theo phần trăm không được vượt quá 100%.');
        }

        const nextCode = dto.code !== undefined ? normalizeCouponCode(dto.code) : existing.code;
        if (nextCode !== existing.code) {
            const dup = await this.prisma.coupon.findUnique({ where: { code: nextCode } });
            if (dup && dup.id !== id) {
                throw new ConflictException(`Mã giảm giá "${nextCode}" đã tồn tại.`);
            }
        }

        const nextStartsAt =
            dto.startsAt !== undefined
                ? dto.startsAt
                    ? new Date(dto.startsAt)
                    : null
                : existing.startsAt;
        const nextExpiresAt =
            dto.expiresAt !== undefined
                ? dto.expiresAt
                    ? new Date(dto.expiresAt)
                    : null
                : existing.expiresAt;
        if (nextStartsAt && nextExpiresAt && nextStartsAt >= nextExpiresAt) {
            throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu.');
        }

        const updated = await this.prisma.coupon.update({
            where: { id },
            data: {
                code: nextCode,
                ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
                discountType: nextType,
                discountValue: new Prisma.Decimal(nextValue.toFixed(2)),
                ...(dto.minOrderUsd !== undefined
                    ? { minOrderUsd: new Prisma.Decimal(dto.minOrderUsd.toFixed(2)) }
                    : {}),
                ...(dto.maxDiscountUsd !== undefined
                    ? {
                          maxDiscountUsd:
                              dto.maxDiscountUsd != null
                                  ? new Prisma.Decimal(dto.maxDiscountUsd.toFixed(2))
                                  : null,
                      }
                    : {}),
                ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
                ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
                startsAt: nextStartsAt,
                expiresAt: nextExpiresAt,
            },
        });

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'COUPON_UPDATED',
            entityType: 'Coupon',
            entityId: updated.id,
            metadata: { code: updated.code, isActive: updated.isActive },
            ipAddress,
        });

        return toCouponDto(updated);
    }

    async remove(
        id: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        const existing = await this.prisma.coupon.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy mã giảm giá.');
        }

        await this.prisma.coupon.delete({ where: { id } });
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'COUPON_DELETED',
            entityType: 'Coupon',
            entityId: id,
            metadata: { code: existing.code },
            ipAddress,
        });

        return { deleted: true };
    }
}
