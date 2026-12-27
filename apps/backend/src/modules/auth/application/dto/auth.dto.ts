import {
    IsBoolean,
    IsEmail,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginRequestDto {
    @ApiProperty({ example: 'admin' })
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    username: string;

    @ApiProperty({ example: 'Admin@123456' })
    @IsString()
    @MinLength(1)
    @MaxLength(255)
    password: string;

    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    rememberMe?: boolean;
}

export class RegisterRequestDto {
    @ApiProperty({ example: 'newcustomer' })
    @IsString()
    @MinLength(3)
    @MaxLength(50)
    @Matches(/^[a-zA-Z0-9._@-]+$/, {
        message: 'Tên đăng nhập chỉ được chứa chữ cái, số và các ký tự . _ @ -',
    })
    username: string;

    @ApiProperty({ example: 'StrongPass@123' })
    @IsString()
    @MinLength(6)
    @MaxLength(128)
    password: string;

    @ApiProperty({ example: 'Nguyễn Văn A' })
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    fullname: string;

    @ApiProperty({ example: 'nguyenvana@example.com' })
    @IsEmail()
    @MaxLength(150)
    email: string;
}

export class ForgotPasswordRequestDto {
    @ApiProperty({ example: 'user@webshop.local' })
    @IsEmail()
    @MaxLength(150)
    email: string;
}

export class ResetPasswordRequestDto {
    @ApiProperty()
    @IsString()
    @MinLength(16)
    @MaxLength(256)
    token: string;

    @ApiProperty()
    @IsString()
    @MinLength(6)
    @MaxLength(128)
    password: string;
}

export class ChangePasswordRequestDto {
    @ApiProperty()
    @IsString()
    @MinLength(1)
    @MaxLength(128)
    currentPassword: string;

    @ApiProperty()
    @IsString()
    @MinLength(6)
    @MaxLength(128)
    newPassword: string;
}
