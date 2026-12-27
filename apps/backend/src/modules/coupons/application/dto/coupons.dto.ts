import { Type } from 'class-transformer';
import {
    IsBoolean,
    IsDateString,
    IsEnum,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CouponDiscountType } from '@webshop/contracts';

export class ValidateCouponDto {
    @ApiProperty({ example: 'WELCOME10' })
    @IsString()
    @MinLength(2)
    @MaxLength(40)
    code: string;

    @ApiPropertyOptional({ example: '50.00' })
    @IsOptional()
    @IsString()
    @Matches(/^\d+(\.\d{1,2})?$/)
    subtotalUsd?: string;
}

export class CreateCouponDto {
    @ApiProperty({ example: 'WELCOME10' })
    @IsString()
    @MinLength(3)
    @MaxLength(40)
    @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Mã giảm giá chỉ chứa chữ, số, dấu - hoặc _.' })
    code: string;

    @ApiPropertyOptional({ example: 'Giảm 10% cho đơn hàng từ $20' })
    @IsOptional()
    @IsString()
    @MaxLength(255)
    description?: string;

    @ApiProperty({ enum: CouponDiscountType })
    @IsEnum(CouponDiscountType)
    discountType: CouponDiscountType;

    @ApiProperty({ example: 10 })
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    @Max(100000)
    discountValue: number;

    @ApiPropertyOptional({ default: 0 })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @Max(1000000)
    minOrderUsd?: number;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    @Max(100000)
    maxDiscountUsd?: number | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(1000000)
    usageLimit?: number | null;

    @ApiPropertyOptional({ default: true })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsDateString()
    startsAt?: string | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsDateString()
    expiresAt?: string | null;
}

export class UpdateCouponDto {
    @ApiPropertyOptional({ example: 'WELCOME10' })
    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(40)
    @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Mã giảm giá chỉ chứa chữ, số, dấu - hoặc _.' })
    code?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(255)
    description?: string;

    @ApiPropertyOptional({ enum: CouponDiscountType })
    @IsOptional()
    @IsEnum(CouponDiscountType)
    discountType?: CouponDiscountType;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    @Max(100000)
    discountValue?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @Max(1000000)
    minOrderUsd?: number;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    @Max(100000)
    maxDiscountUsd?: number | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(1000000)
    usageLimit?: number | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsDateString()
    startsAt?: string | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsDateString()
    expiresAt?: string | null;
}
