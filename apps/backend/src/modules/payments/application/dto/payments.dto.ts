import { IsIn, IsNumber, IsOptional } from 'class-validator';

export class CompleteMockPaymentDto {
    @IsIn(['SUCCESS', 'FAILED'])
    outcome: 'SUCCESS' | 'FAILED';

    @IsOptional()
    @IsNumber()
    simulatedAmountVnd?: number;
}
