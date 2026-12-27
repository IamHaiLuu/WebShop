import {
    IsBoolean,
    IsEmail,
    IsEnum,
    IsOptional,
    IsString,
    IsUUID,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';
import { RoleCode } from '@webshop/contracts';

export class CreateUserDto {
    @IsString()
    @MinLength(3)
    @MaxLength(50)
    @Matches(/^[a-zA-Z0-9._@-]+$/)
    username: string;

    @IsString()
    @MinLength(6)
    @MaxLength(128)
    password: string;

    @IsString()
    @MinLength(1)
    @MaxLength(100)
    fullname: string;

    @IsEmail()
    @MaxLength(150)
    email: string;

    @IsOptional()
    @IsUUID()
    avatarMediaId?: string | null;
}

export class UpdateUserDto {
    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(50)
    @Matches(/^[a-zA-Z0-9._@-]+$/)
    username?: string;

    @IsOptional()
    @IsString()
    @MinLength(6)
    @MaxLength(128)
    password?: string;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    fullname?: string;

    @IsOptional()
    @IsEmail()
    @MaxLength(150)
    email?: string;

    @IsOptional()
    @IsUUID()
    avatarMediaId?: string | null;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @IsBoolean()
    requiresPasswordReset?: boolean;
}

export class AssignRoleDto {
    @IsEnum(RoleCode)
    roleCode: RoleCode;
}

export class UpdateMyProfileDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(120)
    fullname?: string;

    @IsOptional()
    @IsEmail()
    @MaxLength(150)
    email?: string;

    @IsOptional()
    @IsUUID()
    avatarMediaId?: string | null;
}

export class CreateUserAddressDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    label?: string;

    @IsString()
    @MinLength(1)
    @MaxLength(120)
    recipientName: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    phone?: string;

    @IsString()
    @MinLength(3)
    @MaxLength(255)
    address: string;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    country?: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    postalCode?: string;

    @IsOptional()
    @IsBoolean()
    isDefault?: boolean;
}

export class UpdateUserAddressDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    label?: string;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(120)
    recipientName?: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    phone?: string;

    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(255)
    address?: string;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    country?: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    postalCode?: string;

    @IsOptional()
    @IsBoolean()
    isDefault?: boolean;
}
