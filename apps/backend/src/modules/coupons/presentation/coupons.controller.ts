import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import { CartService } from '../../cart/cart.module';
import {
    CreateCouponDto,
    UpdateCouponDto,
    ValidateCouponDto,
} from '../application/dto/coupons.dto';
import { CouponsService } from '../application/services/coupons.service';

@ApiTags('Coupons')
@Controller('coupons')
export class CouponsController {
    constructor(
        private readonly couponsService: CouponsService,
        private readonly cartService: CartService,
    ) {}

    @Post('validate')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Validate a discount coupon against current cart or given subtotal' })
    async validate(@CurrentUser() user: AuthenticatedSessionUser, @Body() dto: ValidateCouponDto) {
        const subtotalUsd =
            dto.subtotalUsd ?? (await this.cartService.getCart(user.userId)).totalAmount;
        return this.couponsService.validateForSubtotal(dto.code, subtotalUsd);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List all coupons (Admin & Staff)' })
    async listAll() {
        return this.couponsService.listAll();
    }

    @Roles(RoleCode.ADMIN)
    @Post()
    @ApiOperation({ summary: 'Create a coupon (ADMIN only)' })
    async create(
        @Body() dto: CreateCouponDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.couponsService.create(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Patch(':id')
    @ApiOperation({ summary: 'Update a coupon (ADMIN only)' })
    async update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateCouponDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.couponsService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Delete(':id')
    @ApiOperation({ summary: 'Delete a coupon (ADMIN only)' })
    async remove(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.couponsService.remove(id, actor, req.ip);
    }
}
