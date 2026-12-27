import {
    IsBoolean,
    IsDateString,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateProductDto {
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name: string;

    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(9999999)
    price: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(1000000)
    quantity?: number;

    @IsString()
    @MinLength(1)
    @MaxLength(16)
    categoryId: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;

    @IsOptional()
    @IsUUID()
    primaryMediaId?: string | null;

    @IsOptional()
    @IsDateString()
    createDate?: string;
}

export class UpdateProductDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name?: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(9999999)
    price?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(1000000)
    quantity?: number;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(16)
    categoryId?: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;

    @IsOptional()
    @IsUUID()
    primaryMediaId?: string | null;

    @IsOptional()
    @IsDateString()
    createDate?: string;
}

export class UpsertProductReviewDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(5)
    rating: number;

    @IsString()
    @MinLength(3, { message: 'Vui lòng nhập nhận xét tối thiểu 3 ký tự.' })
    @MaxLength(2000)
    comment: string;
}
