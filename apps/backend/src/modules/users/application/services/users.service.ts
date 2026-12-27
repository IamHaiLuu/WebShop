import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
    Optional,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { OrderStatusEnum, PaymentStatusEnum, Prisma, RoleCodeEnum } from '@prisma/client';
import {
    ContactTicketStatus,
    CustomerSupportSummaryDto,
    LEGACY_ROLE_MAP,
    OrderStatus,
    PaginatedData,
    PaymentStatus,
    RoleCode,
    UserAddressDto,
    UserAuthorityEntryDto,
    UserDto,
} from '@webshop/contracts';
import { loadAppEnv } from '../../../../config/env.config';
import { NotificationsService } from '../../../notifications/notifications.module';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { type AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { PasswordHasherService } from '../../../auth/infrastructure/password-hasher.service';
import { SessionService } from '../../../auth/infrastructure/session.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import {
    CreateUserAddressDto,
    CreateUserDto,
    UpdateMyProfileDto,
    UpdateUserAddressDto,
    UpdateUserDto,
} from '../dto/users.dto';
import {
    toPrismaRoleCode,
    toUserAddressDto,
    toUserDto,
} from '../../infrastructure/mappers/user.mapper';

@Injectable()
export class UsersService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly passwordHasher: PasswordHasherService,
        private readonly sessionService: SessionService,
        private readonly auditLogs: AuditLogsService,
        @Optional() private readonly redis?: RedisService,
        @Optional() private readonly notifications?: NotificationsService,
    ) {}

    async findAll(params: {
        page?: number;
        limit?: number;
        search?: string;
        adminOnly?: boolean;
        status?: 'all' | 'active' | 'locked' | 'deleted';
    }): Promise<PaginatedData<UserDto>> {
        const page = Math.max(1, params.page ?? 1);
        const limit = Math.min(200, Math.max(1, params.limit ?? 50));
        const skip = (page - 1) * limit;
        const status = params.status ?? 'all';

        const where: Prisma.UserWhereInput = {
            ...(status === 'deleted'
                ? { deletedAt: { not: null } }
                : status === 'locked'
                  ? { deletedAt: null, isActive: false }
                  : status === 'active'
                    ? { deletedAt: null, isActive: true }
                    : { deletedAt: null }),
            ...(params.adminOnly
                ? {
                      userRoles: {
                          some: {
                              role: {
                                  code: { in: [RoleCodeEnum.ADMIN, RoleCodeEnum.STAFF] },
                              },
                          },
                      },
                  }
                : {}),
            ...(params.search && params.search.trim()
                ? {
                      OR: [
                          { username: { contains: params.search.trim(), mode: 'insensitive' } },
                          { fullname: { contains: params.search.trim(), mode: 'insensitive' } },
                          { email: { contains: params.search.trim(), mode: 'insensitive' } },
                      ],
                  }
                : {}),
        };

        const [totalItems, users] = await Promise.all([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                skip,
                take: limit,
                orderBy: { id: 'asc' },
                include: { userRoles: { include: { role: true } } },
            }),
        ]);

        return {
            items: users.map(toUserDto),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async findById(id: number, requester: AuthenticatedSessionUser): Promise<UserDto> {
        const isAdminOrStaff =
            requester.roles.includes(RoleCode.ADMIN) || requester.roles.includes(RoleCode.STAFF);
        if (!isAdminOrStaff && requester.userId !== id) {
            throw new ForbiddenException('Bạn không có quyền xem thông tin tài khoản khác.');
        }

        const user = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            include: { userRoles: { include: { role: true } } },
        });
        if (!user) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }
        return toUserDto(user);
    }

    async create(
        dto: CreateUserDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<UserDto> {
        const normUser = dto.username.trim();
        const normEmail = dto.email.trim().toLowerCase();

        const dup = await this.prisma.user.findFirst({
            where: {
                OR: [
                    { username: { equals: normUser, mode: 'insensitive' } },
                    { email: { equals: normEmail, mode: 'insensitive' } },
                ],
            },
        });
        if (dup) {
            throw new ConflictException('Tên đăng nhập hoặc email đã tồn tại.');
        }

        const passwordHash = await this.passwordHasher.hash(dto.password);
        const customerRole = await this.prisma.role.findUnique({
            where: { code: RoleCodeEnum.CUSTOMER },
        });

        const created = await this.prisma.user.create({
            data: {
                username: normUser,
                passwordHash,
                fullname: dto.fullname.trim(),
                email: normEmail,
                avatarMediaId: dto.avatarMediaId ?? null,
                isActive: true,
                ...(customerRole ? { userRoles: { create: [{ roleId: customerRole.id }] } } : {}),
            },
            include: { userRoles: { include: { role: true } } },
        });

        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_USER_CREATED',
            entityType: 'User',
            entityId: created.id,
            metadata: { username: created.username, email: created.email },
            ipAddress,
        });

        return toUserDto(created);
    }

    async update(
        id: number,
        dto: UpdateUserDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<UserDto> {
        const isAdmin = actor.roles.includes(RoleCode.ADMIN);
        if (!isAdmin && actor.userId !== id) {
            throw new ForbiddenException('Bạn chỉ được phép chỉnh sửa hồ sơ của chính mình.');
        }

        const existing = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            include: { userRoles: { include: { role: true } } },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }

        if (
            !isAdmin &&
            (dto.isActive !== undefined ||
                dto.username !== undefined ||
                dto.requiresPasswordReset !== undefined)
        ) {
            throw new ForbiddenException('Không được phép thay đổi trạng thái hoặc tên đăng nhập.');
        }

        if (dto.username && dto.username.trim().toLowerCase() !== existing.username.toLowerCase()) {
            const dupU = await this.prisma.user.findFirst({
                where: {
                    username: { equals: dto.username.trim(), mode: 'insensitive' },
                    id: { not: id },
                },
            });
            if (dupU) throw new ConflictException('Tên đăng nhập đã tồn tại.');
        }

        if (dto.email && dto.email.trim().toLowerCase() !== existing.email.toLowerCase()) {
            const dupE = await this.prisma.user.findFirst({
                where: {
                    email: { equals: dto.email.trim().toLowerCase(), mode: 'insensitive' },
                    id: { not: id },
                },
            });
            if (dupE) throw new ConflictException('Email đã được sử dụng.');
        }

        let passwordHashUpdate: string | undefined;
        if (dto.password && dto.password.trim().length > 0) {
            passwordHashUpdate = await this.passwordHasher.hash(dto.password);
        }

        const updated = await this.prisma.user.update({
            where: { id },
            data: {
                ...(dto.username ? { username: dto.username.trim() } : {}),
                ...(dto.fullname ? { fullname: dto.fullname.trim() } : {}),
                ...(dto.email ? { email: dto.email.trim().toLowerCase() } : {}),
                ...(dto.avatarMediaId !== undefined ? { avatarMediaId: dto.avatarMediaId } : {}),
                ...(isAdmin && dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
                ...(isAdmin && dto.requiresPasswordReset !== undefined
                    ? { requiresPasswordReset: dto.requiresPasswordReset }
                    : {}),
                ...(passwordHashUpdate
                    ? { passwordHash: passwordHashUpdate, requiresPasswordReset: false }
                    : {}),
            },
            include: { userRoles: { include: { role: true } } },
        });

        if (dto.isActive === false || passwordHashUpdate) {
            await this.sessionService.revokeAllUserSessions(id);
        }

        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'USER_UPDATED',
            entityType: 'User',
            entityId: id,
            metadata: {
                updatedFields: Object.keys(dto).filter((k) => k !== 'password'),
                passwordChanged: Boolean(passwordHashUpdate),
            },
            ipAddress,
        });

        return toUserDto(updated);
    }

    async softDelete(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        if (actor.userId === id) {
            throw new BadRequestException(
                'Bạn không thể tự xóa tài khoản quản trị đang đăng nhập.',
            );
        }

        const target = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            include: { userRoles: { include: { role: true } } },
        });
        if (!target) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }

        const isTargetAdmin = target.userRoles.some((ur) => ur.role.code === RoleCodeEnum.ADMIN);
        if (isTargetAdmin) {
            const activeAdmins = await this.prisma.user.count({
                where: {
                    deletedAt: null,
                    isActive: true,
                    userRoles: { some: { role: { code: RoleCodeEnum.ADMIN } } },
                },
            });
            if (activeAdmins <= 1) {
                throw new BadRequestException(
                    'Không thể xóa quản trị viên (ADMIN) cuối cùng của hệ thống.',
                );
            }
        }

        await this.prisma.user.update({
            where: { id },
            data: {
                isActive: false,
                deletedAt: new Date(),
            },
        });

        await this.sessionService.revokeAllUserSessions(id);

        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_USER_DELETED',
            entityType: 'User',
            entityId: id,
            metadata: { username: target.username },
            ipAddress,
        });

        return { deleted: true };
    }

    async restoreUser(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<UserDto> {
        const target = await this.prisma.user.findUnique({
            where: { id },
            include: { userRoles: { include: { role: true } } },
        });
        if (!target) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }
        if (!target.deletedAt) {
            throw new BadRequestException('Tài khoản này chưa bị xóa mềm.');
        }

        const restored = await this.prisma.user.update({
            where: { id },
            data: {
                deletedAt: null,
                isActive: true,
            },
            include: { userRoles: { include: { role: true } } },
        });

        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_USER_RESTORED',
            entityType: 'User',
            entityId: id,
            metadata: { username: restored.username, email: restored.email },
            ipAddress,
        });

        return toUserDto(restored);
    }

    async forceRevokeUserSessions(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ revoked: true }> {
        const target = await this.prisma.user.findUnique({
            where: { id },
            select: { id: true, username: true },
        });
        if (!target) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }

        await this.sessionService.revokeAllUserSessions(id);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_USER_SESSIONS_REVOKED',
            entityType: 'User',
            entityId: id,
            metadata: { username: target.username },
            ipAddress,
        });

        return { revoked: true };
    }

    async getCustomerSupportSummary(id: number): Promise<CustomerSupportSummaryDto> {
        const user = await this.prisma.user.findUnique({
            where: { id },
            include: { userRoles: { include: { role: true } } },
        });
        if (!user) {
            throw new NotFoundException('Không tìm thấy tài khoản khách hàng.');
        }

        const [orders, cart, wishlistCount, recentContacts] = await Promise.all([
            this.prisma.order.findMany({
                where: { userId: id },
                orderBy: [{ createdAt: 'desc' }],
                select: {
                    id: true,
                    orderCode: true,
                    orderStatus: true,
                    paymentStatus: true,
                    totalAmount: true,
                    trackingCode: true,
                    createdAt: true,
                },
            }),
            this.prisma.cart.findUnique({
                where: { userId: id },
                include: {
                    items: {
                        include: {
                            product: {
                                select: {
                                    id: true,
                                    name: true,
                                    price: true,
                                    quantity: true,
                                    available: true,
                                },
                            },
                        },
                    },
                },
            }),
            this.prisma.wishlistItem.count({ where: { userId: id } }),
            this.prisma.contactMessage.findMany({
                where: { email: { equals: user.email, mode: 'insensitive' } },
                orderBy: { createdAt: 'desc' },
                take: 10,
            }),
        ]);

        let paidOrders = 0;
        let refundPendingOrders = 0;
        let cancelledOrders = 0;
        let totalSpent = 0;

        for (const o of orders) {
            if (
                o.paymentStatus === PaymentStatusEnum.PAID &&
                o.orderStatus !== OrderStatusEnum.CANCELLED
            ) {
                paidOrders += 1;
                totalSpent += Number(o.totalAmount.toFixed(2));
            }
            if (o.paymentStatus === PaymentStatusEnum.REFUND_PENDING) {
                refundPendingOrders += 1;
            }
            if (o.orderStatus === OrderStatusEnum.CANCELLED) {
                cancelledOrders += 1;
            }
        }

        const cartItems = cart?.items ?? [];
        const cartItemCount = cartItems.reduce((sum, ci) => sum + ci.quantity, 0);
        const cartSubtotal = cartItems.reduce(
            (sum, ci) => sum + Number(ci.product.price.toFixed(2)) * ci.quantity,
            0,
        );

        return {
            user: toUserDto(user),
            stats: {
                totalOrders: orders.length,
                paidOrders,
                refundPendingOrders,
                cancelledOrders,
                totalSpentUsd: totalSpent.toFixed(2),
                cartItemCount,
                cartSubtotalUsd: cartSubtotal.toFixed(2),
                wishlistCount,
            },
            recentOrders: orders.slice(0, 12).map((o) => ({
                id: o.id,
                orderCode: o.orderCode,
                orderStatus: o.orderStatus as unknown as OrderStatus,
                paymentStatus: o.paymentStatus as unknown as PaymentStatus,
                totalAmount: o.totalAmount.toFixed(2),
                trackingCode: o.trackingCode ?? null,
                createdAt: o.createdAt.toISOString(),
            })),
            currentCartItems: cartItems.map((ci) => ({
                productId: ci.product.id,
                productName: ci.product.name,
                quantity: ci.quantity,
                unitPrice: ci.unitPrice.toFixed(2),
                livePrice: ci.product.price.toFixed(2),
                liveStock: ci.product.quantity,
                available: ci.product.available,
            })),
            recentContacts: recentContacts.map((c) => ({
                id: c.id,
                name: c.name,
                email: c.email,
                phone: c.phone,
                message: c.message,
                status: (c.status as ContactTicketStatus) ?? ContactTicketStatus.NEW,
                staffNote: c.staffNote ?? null,
                handledByUserId: c.handledByUserId ?? null,
                handledAt: c.handledAt ? c.handledAt.toISOString() : null,
                ipAddress: c.ipAddress,
                createdAt: c.createdAt.toISOString(),
            })),
        };
    }

    async issuePasswordResetForCustomer(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{
        email: string;
        resetLink: string;
        expiresAt: string;
        deliveryMode: 'smtp' | 'console';
    }> {
        const user = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            include: { userRoles: { include: { role: true } } },
        });
        if (!user) {
            throw new NotFoundException('Không tìm thấy tài khoản khách hàng.');
        }

        const actorIsAdmin = actor.roles.includes(RoleCode.ADMIN);
        const targetIsPrivileged = user.userRoles.some(
            (ur) => ur.role.code === RoleCodeEnum.ADMIN || ur.role.code === RoleCodeEnum.STAFF,
        );
        if (!actorIsAdmin && targetIsPrivileged) {
            throw new ForbiddenException(
                'Nhân viên chỉ được cấp liên kết đặt lại mật khẩu cho tài khoản khách hàng, không được thao tác với tài khoản quản trị hoặc nhân viên.',
            );
        }

        const env = loadAppEnv();
        const rawToken = randomBytes(32).toString('hex');
        const tokenHash = createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

        await this.prisma.$transaction([
            this.prisma.passwordResetToken.updateMany({
                where: { userId: user.id, usedAt: null },
                data: { usedAt: new Date() },
            }),
            this.prisma.passwordResetToken.create({
                data: {
                    userId: user.id,
                    tokenHash,
                    expiresAt,
                },
            }),
        ]);

        const publicBase = env.APP_PUBLIC_URL.replace(/\/$/, '');
        const resetLink = `${publicBase}/auth/reset-password?token=${rawToken}`;
        let deliveryMode: 'smtp' | 'console' = 'console';
        if (this.notifications) {
            const sent = await this.notifications.sendPasswordResetEmail(user.email, resetLink);
            deliveryMode = sent.deliveryMode;
        }

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'STAFF_PASSWORD_RESET_ISSUED',
            entityType: 'User',
            entityId: user.id,
            metadata: {
                targetUsername: user.username,
                targetEmail: user.email,
                deliveryMode,
                expiresAt: expiresAt.toISOString(),
            },
            ipAddress,
        });

        return {
            email: user.email,
            resetLink,
            expiresAt: expiresAt.toISOString(),
            deliveryMode,
        };
    }

    async listAuthorities(adminOnly = false): Promise<UserAuthorityEntryDto[]> {
        const rows = await this.prisma.userRole.findMany({
            where: {
                user: {
                    deletedAt: null,
                    ...(adminOnly
                        ? {
                              userRoles: {
                                  some: {
                                      role: {
                                          code: { in: [RoleCodeEnum.ADMIN, RoleCodeEnum.STAFF] },
                                      },
                                  },
                              },
                          }
                        : {}),
                },
            },
            include: {
                user: { select: { id: true, username: true } },
                role: { select: { code: true, legacyCode: true } },
            },
            orderBy: { userId: 'asc' },
        });

        return rows.map((r) => ({
            id: r.id,
            userId: r.user.id,
            username: r.user.username,
            roleCode: r.role.code as unknown as RoleCode,
            legacyRoleCode: r.role.legacyCode,
        }));
    }

    async grantRole(
        userId: number,
        rawRoleCode: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<UserAuthorityEntryDto> {
        const mapped = LEGACY_ROLE_MAP[rawRoleCode.toUpperCase()];
        if (!mapped) {
            throw new BadRequestException(`Mã vai trò không hợp lệ: ${rawRoleCode}`);
        }

        const [user, role] = await Promise.all([
            this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } }),
            this.prisma.role.findUnique({ where: { code: toPrismaRoleCode(mapped) } }),
        ]);
        if (!user || !role) {
            throw new NotFoundException('Không tìm thấy tài khoản hoặc vai trò.');
        }

        const saved = await this.prisma.userRole.upsert({
            where: { userId_roleId: { userId: user.id, roleId: role.id } },
            update: {},
            create: { userId: user.id, roleId: role.id },
        });

        // Force session refresh so new privileges apply cleanly on re-login
        if (user.id !== actor.userId) {
            await this.sessionService.revokeAllUserSessions(user.id);
        }

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ROLE_GRANTED',
            entityType: 'UserRole',
            entityId: saved.id,
            metadata: { targetUserId: user.id, targetUsername: user.username, roleCode: mapped },
            ipAddress,
        });

        return {
            id: saved.id,
            userId: user.id,
            username: user.username,
            roleCode: mapped,
            legacyRoleCode: role.legacyCode,
        };
    }

    async revokeRole(
        userId: number,
        rawRoleCode: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ revoked: true }> {
        const mapped = LEGACY_ROLE_MAP[rawRoleCode.toUpperCase()];
        if (!mapped) {
            throw new BadRequestException(`Mã vai trò không hợp lệ: ${rawRoleCode}`);
        }

        if (mapped === RoleCode.ADMIN && actor.userId === userId) {
            throw new BadRequestException('Bạn không thể tự thu hồi quyền ADMIN của chính mình.');
        }

        const role = await this.prisma.role.findUnique({
            where: { code: toPrismaRoleCode(mapped) },
        });
        if (!role) {
            throw new NotFoundException('Không tìm thấy vai trò.');
        }

        if (mapped === RoleCode.ADMIN) {
            const adminCount = await this.prisma.userRole.count({
                where: {
                    roleId: role.id,
                    user: { deletedAt: null, isActive: true },
                },
            });
            if (adminCount <= 1) {
                throw new BadRequestException(
                    'Hệ thống phải luôn có ít nhất một tài khoản ADMIN hoạt động.',
                );
            }
        }

        await this.prisma.userRole.deleteMany({
            where: { userId, roleId: role.id },
        });

        await this.sessionService.revokeAllUserSessions(userId);

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ROLE_REVOKED',
            entityType: 'UserRole',
            entityId: `${userId}:${mapped}`,
            metadata: { targetUserId: userId, roleCode: mapped },
            ipAddress,
        });

        return { revoked: true };
    }

    async updateMyProfile(
        actor: AuthenticatedSessionUser,
        dto: UpdateMyProfileDto,
        ipAddress?: string,
    ): Promise<UserDto> {
        const existing = await this.prisma.user.findFirst({
            where: { id: actor.userId, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy tài khoản.');
        }

        const nextEmail = dto.email ? dto.email.trim().toLowerCase() : undefined;
        if (nextEmail && nextEmail !== existing.email.toLowerCase()) {
            const dup = await this.prisma.user.findFirst({
                where: {
                    email: { equals: nextEmail, mode: 'insensitive' },
                    id: { not: actor.userId },
                },
            });
            if (dup) {
                throw new ConflictException('Email này đã được tài khoản khác sử dụng.');
            }
        }

        if (dto.avatarMediaId) {
            const media = await this.prisma.media.findUnique({ where: { id: dto.avatarMediaId } });
            if (!media) {
                throw new BadRequestException('Ảnh đại diện được chọn không tồn tại.');
            }
        }

        const updated = await this.prisma.user.update({
            where: { id: actor.userId },
            data: {
                ...(dto.fullname !== undefined ? { fullname: dto.fullname.trim() } : {}),
                ...(nextEmail !== undefined ? { email: nextEmail } : {}),
                ...(dto.avatarMediaId !== undefined ? { avatarMediaId: dto.avatarMediaId } : {}),
            },
            include: { userRoles: { include: { role: true } } },
        });

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CUSTOMER_PROFILE_UPDATED',
            entityType: 'User',
            entityId: actor.userId,
            metadata: {
                updatedFields: Object.keys(dto),
            },
            ipAddress,
        });

        return toUserDto(updated);
    }

    async listMyAddresses(userId: number): Promise<UserAddressDto[]> {
        const rows = await this.prisma.userAddress.findMany({
            where: { userId },
            orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
        });
        return rows.map(toUserAddressDto);
    }

    async createMyAddress(userId: number, dto: CreateUserAddressDto): Promise<UserAddressDto> {
        const existingCount = await this.prisma.userAddress.count({ where: { userId } });
        if (existingCount >= 10) {
            throw new BadRequestException(
                'Sổ địa chỉ tối đa 10 địa chỉ. Vui lòng xóa bớt địa chỉ cũ trước khi thêm mới.',
            );
        }

        const shouldBeDefault = Boolean(dto.isDefault) || existingCount === 0;

        const created = await this.prisma.$transaction(async (tx) => {
            if (shouldBeDefault) {
                await tx.userAddress.updateMany({
                    where: { userId, isDefault: true },
                    data: { isDefault: false },
                });
            }
            return tx.userAddress.create({
                data: {
                    userId,
                    label: dto.label?.trim() || 'Nhà riêng',
                    recipientName: dto.recipientName.trim(),
                    phone: dto.phone?.trim() ?? '',
                    address: dto.address.trim(),
                    country: dto.country?.trim() || 'Vietnam',
                    postalCode: dto.postalCode?.trim() ?? '',
                    isDefault: shouldBeDefault,
                },
            });
        });

        return toUserAddressDto(created);
    }

    async updateMyAddress(
        userId: number,
        addressId: string,
        dto: UpdateUserAddressDto,
    ): Promise<UserAddressDto> {
        const existing = await this.prisma.userAddress.findFirst({
            where: { id: addressId, userId },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy địa chỉ giao hàng.');
        }

        const updated = await this.prisma.$transaction(async (tx) => {
            if (dto.isDefault === true) {
                await tx.userAddress.updateMany({
                    where: { userId, isDefault: true, id: { not: addressId } },
                    data: { isDefault: false },
                });
            }
            return tx.userAddress.update({
                where: { id: addressId },
                data: {
                    ...(dto.label !== undefined ? { label: dto.label.trim() || 'Nhà riêng' } : {}),
                    ...(dto.recipientName !== undefined
                        ? { recipientName: dto.recipientName.trim() }
                        : {}),
                    ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
                    ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
                    ...(dto.country !== undefined
                        ? { country: dto.country.trim() || 'Vietnam' }
                        : {}),
                    ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() } : {}),
                    ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
                },
            });
        });

        return toUserAddressDto(updated);
    }

    async deleteMyAddress(userId: number, addressId: string): Promise<{ deleted: true }> {
        const existing = await this.prisma.userAddress.findFirst({
            where: { id: addressId, userId },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy địa chỉ giao hàng.');
        }

        await this.prisma.$transaction(async (tx) => {
            await tx.userAddress.delete({ where: { id: addressId } });
            if (existing.isDefault) {
                const nextLatest = await tx.userAddress.findFirst({
                    where: { userId },
                    orderBy: { updatedAt: 'desc' },
                });
                if (nextLatest) {
                    await tx.userAddress.update({
                        where: { id: nextLatest.id },
                        data: { isDefault: true },
                    });
                }
            }
        });

        return { deleted: true };
    }
}
