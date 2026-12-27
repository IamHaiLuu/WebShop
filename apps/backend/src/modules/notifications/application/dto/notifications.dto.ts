import {
    IsBoolean,
    IsEmail,
    IsEnum,
    IsOptional,
    IsString,
    MaxLength,
    MinLength,
} from 'class-validator';
import { ContactTicketStatus } from '@webshop/contracts';

export class ContactMessageDto {
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name: string;

    @IsEmail()
    @MaxLength(150)
    email: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    phone?: string;

    @IsString()
    @MinLength(3)
    @MaxLength(5000)
    message: string;
}

export class NewsletterSubscribeDto {
    @IsEmail({}, { message: 'Vui lòng nhập địa chỉ email hợp lệ.' })
    @MaxLength(150)
    email: string;
}

export class UpdateSubscriberStatusDto {
    @IsBoolean()
    isActive: boolean;
}

export class UpdateContactTicketDto {
    @IsEnum(ContactTicketStatus)
    status: ContactTicketStatus;

    @IsOptional()
    @IsString()
    @MaxLength(1000)
    staffNote?: string | null;
}
