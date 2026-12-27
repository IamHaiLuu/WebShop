import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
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
}

export class UpdateOrderStatusDto {
    @ApiProperty({ enum: OrderStatus })
    @IsEnum(OrderStatus)
    orderStatus: OrderStatus;
}
