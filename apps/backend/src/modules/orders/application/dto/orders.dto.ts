import {
    IsBoolean,
    IsEnum,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentProviderCode } from '@webshop/contracts';

export class CreateCheckoutDto {
    @ApiProperty({ example: 'Km 10 Đường Nguyễn Trãi, Hà Đông, Hà Nội' })
    @IsString()
    @MinLength(3)
    @MaxLength(255)
    address: string;

    @ApiPropertyOptional({ default: 'Vietnam' })
    @IsOptional()
    @IsString()
    @MaxLength(80)
    country?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(30)
    postalCode?: string;

    @ApiPropertyOptional({ enum: PaymentProviderCode })
    @IsOptional()
    @IsEnum(PaymentProviderCode)
    provider?: PaymentProviderCode;

    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    confirmPriceChange?: boolean;

    @ApiPropertyOptional({ example: '190.00' })
    @IsOptional()
    @IsString()
    @Matches(/^\d+(\.\d{1,2})?$/)
    expectedTotalUsd?: string;

    @ApiPropertyOptional({ example: 'chk-1735289000-a1b2c3d4' })
    @IsOptional()
    @IsString()
    @MinLength(8)
    @MaxLength(100)
    idempotencyKey?: string;
}

export class UpdateOrderStatusDto {
    @ApiProperty({ enum: OrderStatus })
    @IsEnum(OrderStatus)
    orderStatus: OrderStatus;
}

export class ConfirmOrderRefundDto {
    @ApiPropertyOptional({
        description:
            'Mã giao dịch hoàn tiền đối soát từ VNPay Merchant Portal (để trống nếu gọi API hoàn tiền trực tiếp qua cổng thanh toán)',
    })
    @IsOptional()
    @IsString()
    @MinLength(4)
    @MaxLength(100)
    externalRefundTransactionId?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(255)
    reason?: string;
}
