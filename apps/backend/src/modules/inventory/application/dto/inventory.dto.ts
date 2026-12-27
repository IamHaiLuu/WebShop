import { Type } from 'class-transformer';
import {
    IsBoolean,
    IsIn,
    IsInt,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';

export class AdminAdjustInventoryDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    productId: number;

    @IsIn(['DELTA', 'SET'])
    mode: 'DELTA' | 'SET';

    @Type(() => Number)
    @IsInt()
    @Min(-1000000)
    @Max(1000000)
    quantity: number;

    @IsString()
    @MinLength(3, { message: 'Vui lòng nhập lý do điều chỉnh tồn kho tối thiểu 3 ký tự.' })
    @MaxLength(255)
    note: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;
}
