import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class AddCartItemDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    productId: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(200)
    quantity?: number;
}

export class UpdateCartItemDto {
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(200)
    quantity: number;
}
