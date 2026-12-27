import {
    IsBoolean,
    IsEnum,
    IsIn,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    OrderCancelReason,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
} from '@webshop/contracts';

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

    @ApiPropertyOptional({ example: 'WELCOME10' })
    @IsOptional()
    @IsString()
    @MaxLength(40)
    couponCode?: string;

    @ApiPropertyOptional({ example: 'Giao giờ hành chính, gọi trước 15 phút.' })
    @IsOptional()
    @IsString()
    @MaxLength(500)
    customerNote?: string;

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

export class AdminOverrideOrderDto {
    @ApiPropertyOptional({ example: 'Số 10 Nguyễn Trãi, Hà Đông, Hà Nội' })
    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(255)
    address?: string;

    @ApiPropertyOptional({ example: 'Vietnam' })
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    country?: string;

    @ApiPropertyOptional({ example: '100000' })
    @IsOptional()
    @IsString()
    @MaxLength(30)
    postalCode?: string;

    @ApiPropertyOptional({ enum: OrderStatus })
    @IsOptional()
    @IsEnum(OrderStatus)
    orderStatus?: OrderStatus;

    @ApiPropertyOptional({ enum: PaymentStatus })
    @IsOptional()
    @IsEnum(PaymentStatus)
    paymentStatus?: PaymentStatus;

    @ApiPropertyOptional({ enum: OrderCancelReason, nullable: true })
    @IsOptional()
    @IsEnum(OrderCancelReason)
    cancelReason?: OrderCancelReason | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    vnpayTransactionId?: string | null;

    @ApiPropertyOptional({ example: '15.00' })
    @IsOptional()
    @IsString()
    @Matches(/^\d+(\.\d{1,2})?$/)
    shippingFeeUsd?: string;

    @ApiPropertyOptional({ example: '190.00' })
    @IsOptional()
    @IsString()
    @Matches(/^\d+(\.\d{1,2})?$/)
    totalAmount?: string;

    @ApiPropertyOptional({ enum: ['NONE', 'RELEASE', 'RESERVE'], default: 'NONE' })
    @IsOptional()
    @IsIn(['NONE', 'RELEASE', 'RESERVE'])
    inventoryAction?: 'NONE' | 'RELEASE' | 'RESERVE';

    @ApiProperty({ example: 'Khách chuyển khoản thủ công đã đối soát sao kê ngân hàng' })
    @IsString()
    @MinLength(5, { message: 'Lý do can thiệp ngoại lệ phải có ít nhất 5 ký tự.' })
    @MaxLength(500)
    overrideReason: string;
}

export class UpdateOrderSupportNoteDto {
    @ApiPropertyOptional({ example: 'GHN-8829104' })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    trackingCode?: string | null;

    @ApiPropertyOptional({ example: 'Khách hẹn giao giờ hành chính, gọi trước 15 phút.' })
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    internalNote?: string | null;
}
