import { Prisma, RoleCodeEnum, UserAddress } from '@prisma/client';
import { RoleCode, UserAddressDto, UserDto } from '@webshop/contracts';

export type UserWithRolesAndMedia = Prisma.UserGetPayload<{
    include: {
        userRoles: {
            include: {
                role: true;
            };
        };
    };
}>;

const ROLE_PRIORITY: Record<RoleCode, number> = {
    [RoleCode.ADMIN]: 1,
    [RoleCode.STAFF]: 2,
    [RoleCode.CUSTOMER]: 3,
};

export function extractSortedRoles(user: UserWithRolesAndMedia): RoleCode[] {
    const roles = user.userRoles.map((ur) => ur.role.code as unknown as RoleCode);
    if (roles.length === 0) {
        return [RoleCode.CUSTOMER];
    }
    return Array.from(new Set(roles)).sort(
        (a, b) => (ROLE_PRIORITY[a] ?? 99) - (ROLE_PRIORITY[b] ?? 99),
    );
}

export function resolveUserAvatarUrl(user: {
    avatarMediaId: string | null;
    legacyPhotoUrl: string | null;
}): string {
    if (user.avatarMediaId) {
        return `/api/v1/media/${user.avatarMediaId}?variant=avatar`;
    }
    if (user.legacyPhotoUrl && user.legacyPhotoUrl.startsWith('/')) {
        return user.legacyPhotoUrl;
    }
    return '/assetss/img/avatar.jpg';
}

export function toUserDto(user: UserWithRolesAndMedia): UserDto {
    return {
        id: user.id,
        username: user.username,
        fullname: user.fullname,
        email: user.email,
        avatarUrl: resolveUserAvatarUrl(user),
        avatarMediaId: user.avatarMediaId,
        isActive: user.isActive && !user.deletedAt,
        requiresPasswordReset: user.requiresPasswordReset,
        deletedAt: user.deletedAt ? user.deletedAt.toISOString() : null,
        roles: extractSortedRoles(user),
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
    };
}

export function toPrismaRoleCode(role: RoleCode): RoleCodeEnum {
    return role as unknown as RoleCodeEnum;
}

export function toUserAddressDto(address: UserAddress): UserAddressDto {
    return {
        id: address.id,
        label: address.label,
        recipientName: address.recipientName,
        phone: address.phone,
        address: address.address,
        country: address.country,
        postalCode: address.postalCode,
        isDefault: address.isDefault,
        createdAt: address.createdAt.toISOString(),
        updatedAt: address.updatedAt.toISOString(),
    };
}
