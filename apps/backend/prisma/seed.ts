import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import sharp from 'sharp';
import { S3Client, PutObjectCommand, HeadBucketCommand } from '@aws-sdk/client-s3';
import {
    PrismaClient,
    Prisma,
    RoleCodeEnum,
    MediaPurposeEnum,
    MediaVariantEnum,
    OrderStatusEnum,
    PaymentStatusEnum,
    PaymentProviderEnum,
    InventoryTxTypeEnum,
} from '@prisma/client';
import { removeVietnameseAccents } from '@webshop/shared-utils';

const prisma = new PrismaClient();

const CATEGORIES_SEED = [
    {
        id: '1000',
        name: 'Đồng hồ đeo tay',
        note: 'Đồng hồ',
        description: 'Đồng hồ đeo tay chất lượng cao',
        accent: '#c99b3b',
    },
    {
        id: '1001',
        name: 'Máy tính xách tay',
        note: 'Máy tính',
        description: 'Các loại máy tính xách tay hiện đại',
        accent: '#3b6ea5',
    },
    {
        id: '1002',
        name: 'Máy ảnh',
        note: 'Máy ảnh',
        description: 'Máy ảnh chụp hình chuyên nghiệp và nghiệp dư',
        accent: '#4a5568',
    },
    {
        id: '1003',
        name: 'Điện thoại',
        note: 'Điện thoại',
        description: 'Điện thoại di động thông minh',
        accent: '#605daf',
    },
    {
        id: '1004',
        name: 'Nước hoa',
        note: 'Nước hoa',
        description: 'Nước hoa thơm ngát các loại',
        accent: '#d56b8a',
    },
    {
        id: '1005',
        name: 'Nữ trang',
        note: 'Nữ trang',
        description: 'Nữ trang sang trọng và tinh xảo',
        accent: '#d4845a',
    },
    {
        id: '1006',
        name: 'Nón thời trang',
        note: 'Nón',
        description: 'Nón thời trang đa dạng kiểu dáng',
        accent: '#2f855a',
    },
    {
        id: '1007',
        name: 'Túi xách du lịch',
        note: 'Túi xách',
        description: 'Túi xách du lịch bền bỉ và tiện lợi',
        accent: '#8b5e3c',
    },
];

const PRODUCTS_SEED: Array<{
    id: number;
    name: string;
    price: string;
    quantity: number;
    createDate: string;
    available: boolean;
    categoryId: string;
}> = [
    {
        id: 1001,
        name: 'Aniseed Syrup',
        price: '190.00',
        quantity: 15,
        createDate: '2025-06-20',
        available: true,
        categoryId: '1000',
    },
    {
        id: 1002,
        name: 'Change',
        price: '19.00',
        quantity: 12,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1000',
    },
    {
        id: 1003,
        name: 'Aniseed Pro Edition',
        price: '10.00',
        quantity: 8,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1004,
        name: 'Chef Cajun Seasoning',
        price: '22.00',
        quantity: 10,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1005,
        name: 'Chef Antons Gumbo Mix',
        price: '21.35',
        quantity: 9,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1006,
        name: 'Grandmas Boysenberry',
        price: '25.00',
        quantity: 6,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1007,
        name: 'Uncle Bobs Dried',
        price: '30.00',
        quantity: 7,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1006',
    },
    {
        id: 1008,
        name: 'Northwood Cranberry',
        price: '40.00',
        quantity: 5,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1009,
        name: 'Mishi Kobe Niku',
        price: '97.00',
        quantity: 29,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1005',
    },
    {
        id: 1010,
        name: 'Ikura',
        price: '31.00',
        quantity: 31,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1007',
    },
    {
        id: 1011,
        name: 'Queso Cabrales',
        price: '30.00',
        quantity: 5,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1003',
    },
    {
        id: 1012,
        name: 'Queso Manchego',
        price: '38.00',
        quantity: 86,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1003',
    },
    {
        id: 1013,
        name: 'Konbu',
        price: '6.00',
        quantity: 24,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1007',
    },
    {
        id: 1014,
        name: 'Tofu',
        price: '23.25',
        quantity: 35,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1006',
    },
    {
        id: 1015,
        name: 'Genen Shouyu',
        price: '15.50',
        quantity: 39,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1016,
        name: 'Pavlova',
        price: '17.45',
        quantity: 29,
        createDate: '2025-06-23',
        available: false,
        categoryId: '1002',
    },
    {
        id: 1017,
        name: 'Alice Mutton',
        price: '39.00',
        quantity: 0,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1005',
    },
    {
        id: 1018,
        name: 'Carnarvon Tigers',
        price: '62.50',
        quantity: 42,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1007',
    },
    {
        id: 1019,
        name: 'Teatime Chocolate Biscuits',
        price: '9.20',
        quantity: 25,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1020,
        name: 'Sir Rodney Scones',
        price: '10.00',
        quantity: 0,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1021,
        name: 'Gustaf S Knackebrod',
        price: '21.00',
        quantity: 76,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1022,
        name: 'Tunnbrod',
        price: '9.00',
        quantity: 67,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1003',
    },
    {
        id: 1023,
        name: 'Guarana Fantastica',
        price: '4.50',
        quantity: 20,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1004',
    },
    {
        id: 1024,
        name: 'NuNuCa Nuß-Nougat',
        price: '14.00',
        quantity: 39,
        createDate: '2025-06-19',
        available: true,
        categoryId: '1000',
    },
    {
        id: 1025,
        name: 'Gumbars',
        price: '31.23',
        quantity: 15,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1026,
        name: 'Schoggi Schokolade',
        price: '43.90',
        quantity: 49,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1027,
        name: 'Rosenblum Bratwurst',
        price: '17.45',
        quantity: 0,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1028,
        name: 'Thuringer Rostbratwurst',
        price: '12.50',
        quantity: 32,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1006',
    },
    {
        id: 1029,
        name: 'Sasquatch Ale',
        price: '14.00',
        quantity: 6,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1005',
    },
    {
        id: 1030,
        name: 'Steeleye Stout',
        price: '18.00',
        quantity: 55,
        createDate: '2025-06-23',
        available: true,
        categoryId: '1007',
    },
    {
        id: 1031,
        name: 'Đồng hồ Julie Classic Gold',
        price: '129.00',
        quantity: 18,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1000',
    },
    {
        id: 1032,
        name: 'Máy tính xách tay Julie UltraBook',
        price: '899.00',
        quantity: 10,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1001',
    },
    {
        id: 1033,
        name: 'Máy ảnh Julie Mirrorless Pro',
        price: '540.00',
        quantity: 7,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1002',
    },
    {
        id: 1034,
        name: 'Điện thoại Julie Nova 5G',
        price: '420.00',
        quantity: 22,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1003',
    },
    {
        id: 1035,
        name: 'Nước hoa Julie Rose Hương Xuân',
        price: '75.00',
        quantity: 30,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1004',
    },
    {
        id: 1036,
        name: 'Túi xách du lịch Hà Nội Explorer',
        price: '68.50',
        quantity: 16,
        createDate: '2025-06-24',
        available: true,
        categoryId: '1007',
    },
];

const DEMO_CUSTOMERS = [
    { id: 4, username: 'anatr', fullname: 'Ana Trujillo', email: 'anatr@demo.local' },
    { id: 5, username: 'anton', fullname: 'Antonio Moreno', email: 'anton@demo.local' },
    { id: 6, username: 'arout', fullname: 'Thomas Hardy', email: 'arout@demo.local' },
    { id: 7, username: 'bergs', fullname: 'Christina Berglund', email: 'bergs@demo.local' },
    { id: 8, username: 'blaus', fullname: 'Hanna Moos', email: 'blaus@demo.local' },
    { id: 9, username: 'blonp', fullname: 'Frédérique Citeaux', email: 'blonp@demo.local' },
    { id: 10, username: 'bottm', fullname: 'Elizabeth Lincoln', email: 'bottm@demo.local' },
    { id: 11, username: 'bsbev', fullname: 'Victoria Ashworth', email: 'bsbev@demo.local' },
    { id: 12, username: 'cactu', fullname: 'Patricio Simpson', email: 'cactu@demo.local' },
    { id: 13, username: 'centc', fullname: 'Francisco Chang', email: 'centc@demo.local' },
    { id: 14, username: 'chops', fullname: 'Yang Wang', email: 'chops@demo.local' },
    { id: 15, username: 'folig', fullname: 'Martine Rancé', email: 'folig@demo.local' },
];

function escapeXml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function buildProductSvg(
    title: string,
    categoryLabel: string,
    price: string,
    accent: string,
): Buffer {
    const safeTitle = escapeXml(title.length > 26 ? `${title.slice(0, 24)}...` : title);
    const safeCat = escapeXml(categoryLabel);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f9fafb"/>
        <stop offset="100%" stop-color="#eef1f5"/>
      </linearGradient>
    </defs>
    <rect width="800" height="800" fill="url(#bg)"/>
    <circle cx="400" cy="340" r="190" fill="${accent}" opacity="0.12"/>
    <circle cx="400" cy="340" r="135" fill="none" stroke="${accent}" stroke-width="10" opacity="0.85"/>
    <rect x="335" y="210" width="130" height="260" rx="26" fill="#ffffff" stroke="${accent}" stroke-width="8"/>
    <circle cx="400" cy="340" r="46" fill="${accent}" opacity="0.22"/>
    <line x1="400" y1="340" x2="400" y2="305" stroke="#343434" stroke-width="6" stroke-linecap="round"/>
    <line x1="400" y1="340" x2="428" y2="340" stroke="#f76b6a" stroke-width="5" stroke-linecap="round"/>
    <rect x="120" y="575" width="560" height="145" rx="18" fill="#ffffff" opacity="0.95"/>
    <text x="400" y="622" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="${accent}">${safeCat}</text>
    <text x="400" y="665" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#343434">${safeTitle}</text>
    <text x="400" y="702" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#f76b6a">$${escapeXml(price)}</text>
  </svg>`;
    return Buffer.from(svg, 'utf8');
}

async function createGarageClientIfAvailable(): Promise<S3Client | null> {
    const endpoint = process.env.S3_ENDPOINT;
    const accessKeyId = process.env.S3_ACCESS_KEY;
    const secretAccessKey = process.env.S3_SECRET_KEY;
    const bucket = process.env.S3_BUCKET_PRODUCTS ?? 'product-images';

    if (!endpoint || !accessKeyId || !secretAccessKey) {
        return null;
    }

    const client = new S3Client({
        endpoint,
        region: process.env.S3_REGION ?? 'garage',
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
    });

    try {
        await client.send(new HeadBucketCommand({ Bucket: bucket }));
        return client;
    } catch (err) {
        console.warn(
            `Garage bucket "${bucket}" not reachable yet (${(err as Error).message}); seeding without S3 upload.`,
        );
        return null;
    }
}

const FORBIDDEN_DEMO_PASSWORDS = new Set([
    'Admin@123456',
    'Staff@123456',
    'User@123456',
    'Customer@123456',
    'admin',
    'admin123',
    '123456',
    '12345678',
    'password',
]);

export interface SeedAdminBootstrapConfig {
    username: string;
    email: string;
    password: string;
    fullname: string;
}

export interface ResolvedSeedPlan {
    mode: 'production-safe' | 'demo';
    seedDemoCatalogAndUsers: boolean;
    customAdmin: SeedAdminBootstrapConfig | null;
}

export function resolveSeedPlan(
    env: Record<string, string | undefined> = process.env,
    argv: string[] = process.argv,
): ResolvedSeedPlan {
    const isProduction = env.NODE_ENV === 'production';
    const allowDemo =
        argv.includes('--demo') ||
        ['true', '1', 'yes', 'on'].includes((env.ALLOW_DEMO_SEED ?? '').trim().toLowerCase());

    const rawUser = (env.SEED_ADMIN_USERNAME ?? '').trim();
    const rawEmail = (env.SEED_ADMIN_EMAIL ?? '').trim();
    const rawPassword = env.SEED_ADMIN_PASSWORD ?? '';
    const rawFullname = (env.SEED_ADMIN_FULLNAME ?? '').trim() || 'Quản trị viên hệ thống';

    const hasAnyCustomAdminInput = Boolean(rawUser || rawEmail || rawPassword);
    let customAdmin: SeedAdminBootstrapConfig | null = null;

    if (hasAnyCustomAdminInput) {
        if (!rawUser || !rawEmail || !rawEmail.includes('@') || !rawPassword) {
            throw new Error(
                'SEED_ADMIN_USERNAME, SEED_ADMIN_EMAIL hợp lệ và SEED_ADMIN_PASSWORD phải được cung cấp đầy đủ cùng nhau.',
            );
        }
        if (
            rawUser.toUpperCase().includes('CHANGE_ME') ||
            rawEmail.toUpperCase().includes('CHANGE_ME') ||
            rawPassword.toUpperCase().includes('CHANGE_ME')
        ) {
            throw new Error(
                'Giá trị SEED_ADMIN_* vẫn đang là placeholder CHANGE_ME. Vui lòng đặt thông tin quản trị riêng trước khi chạy seed.',
            );
        }
        if (rawPassword.length < 12 || FORBIDDEN_DEMO_PASSWORDS.has(rawPassword)) {
            throw new Error(
                'SEED_ADMIN_PASSWORD phải có ít nhất 12 ký tự và không được trùng với mật khẩu demo cố định.',
            );
        }
        customAdmin = {
            username: rawUser,
            email: rawEmail,
            password: rawPassword,
            fullname: rawFullname,
        };
    }

    if (isProduction && !allowDemo) {
        return {
            mode: 'production-safe',
            seedDemoCatalogAndUsers: false,
            customAdmin,
        };
    }

    return {
        mode: 'demo',
        seedDemoCatalogAndUsers: true,
        customAdmin,
    };
}

async function main(): Promise<void> {
    const plan = resolveSeedPlan(process.env, process.argv);
    console.log(`Seeding WebShop 2.0 PostgreSQL database (mode=${plan.mode})...`);

    // 1. Roles & Permissions
    const adminRole = await prisma.role.upsert({
        where: { code: RoleCodeEnum.ADMIN },
        update: { name: 'Directors', legacyCode: 'DIRE' },
        create: {
            code: RoleCodeEnum.ADMIN,
            legacyCode: 'DIRE',
            name: 'Directors',
            description: 'Quản trị viên toàn quyền hệ thống',
        },
    });

    const staffRole = await prisma.role.upsert({
        where: { code: RoleCodeEnum.STAFF },
        update: { name: 'Staffs', legacyCode: 'STAF' },
        create: {
            code: RoleCodeEnum.STAFF,
            legacyCode: 'STAF',
            name: 'Staffs',
            description: 'Nhân viên vận hành sản phẩm, danh mục và đơn hàng',
        },
    });

    const customerRole = await prisma.role.upsert({
        where: { code: RoleCodeEnum.CUSTOMER },
        update: { name: 'Customers', legacyCode: 'CUST' },
        create: {
            code: RoleCodeEnum.CUSTOMER,
            legacyCode: 'CUST',
            name: 'Customers',
            description: 'Khách hàng mua sắm trên Storefront',
        },
    });

    const permissionDefs = [
        {
            code: 'dashboard:view',
            description: 'Xem thống kê Admin Dashboard',
            roles: [adminRole.id, staffRole.id],
        },
        {
            code: 'products:write',
            description: 'Thêm và cập nhật sản phẩm',
            roles: [adminRole.id, staffRole.id],
        },
        {
            code: 'products:delete',
            description: 'Xóa sản phẩm',
            roles: [adminRole.id, staffRole.id],
        },
        {
            code: 'categories:write',
            description: 'Thêm và cập nhật danh mục',
            roles: [adminRole.id, staffRole.id],
        },
        { code: 'categories:delete', description: 'Xóa danh mục', roles: [adminRole.id] },
        {
            code: 'users:read',
            description: 'Xem danh sách khách hàng',
            roles: [adminRole.id, staffRole.id],
        },
        { code: 'users:write', description: 'Quản lý tài khoản người dùng', roles: [adminRole.id] },
        {
            code: 'roles:manage',
            description: 'Cấp và thu hồi vai trò hệ thống',
            roles: [adminRole.id],
        },
        {
            code: 'orders:manage',
            description: 'Xem và cập nhật trạng thái mọi đơn hàng',
            roles: [adminRole.id, staffRole.id],
        },
        {
            code: 'media:upload',
            description: 'Tải lên và quản lý tệp media',
            roles: [adminRole.id, staffRole.id],
        },
    ];

    for (const pDef of permissionDefs) {
        const perm = await prisma.permission.upsert({
            where: { code: pDef.code },
            update: { description: pDef.description },
            create: { code: pDef.code, description: pDef.description },
        });
        for (const rId of pDef.roles) {
            await prisma.rolePermission.upsert({
                where: { roleId_permissionId: { roleId: rId, permissionId: perm.id } },
                update: {},
                create: { roleId: rId, permissionId: perm.id },
            });
        }
    }

    const argonOpts: argon2.Options = {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
    };

    if (!plan.seedDemoCatalogAndUsers) {
        // Production-safe seed: NEVER create fixed-password demo accounts or fake orders.
        const existingCategoryCount = await prisma.category.count();
        if (existingCategoryCount === 0) {
            for (const cat of CATEGORIES_SEED) {
                await prisma.category.upsert({
                    where: { id: cat.id },
                    update: { name: cat.name, note: cat.note, description: cat.description },
                    create: {
                        id: cat.id,
                        name: cat.name,
                        note: cat.note,
                        description: cat.description,
                    },
                });
            }
        }

        if (plan.customAdmin) {
            const customAdminHash = await argon2.hash(plan.customAdmin.password, argonOpts);
            const bootstrappedAdmin = await prisma.user.upsert({
                where: { username: plan.customAdmin.username },
                update: {
                    email: plan.customAdmin.email,
                    fullname: plan.customAdmin.fullname,
                    passwordHash: customAdminHash,
                    isActive: true,
                },
                create: {
                    username: plan.customAdmin.username,
                    email: plan.customAdmin.email,
                    fullname: plan.customAdmin.fullname,
                    passwordHash: customAdminHash,
                    isActive: true,
                },
            });

            for (const rId of [adminRole.id, staffRole.id, customerRole.id]) {
                await prisma.userRole.upsert({
                    where: { userId_roleId: { userId: bootstrappedAdmin.id, roleId: rId } },
                    update: {},
                    create: { userId: bootstrappedAdmin.id, roleId: rId },
                });
            }
            console.log(
                `[Production Seed] Bootstrapped dedicated administrator "${bootstrappedAdmin.username}" (${bootstrappedAdmin.email}).`,
            );
        } else {
            const existingAdminCount = await prisma.userRole.count({
                where: {
                    roleId: adminRole.id,
                    user: { isActive: true, deletedAt: null },
                },
            });
            if (existingAdminCount === 0) {
                throw new Error(
                    'Security block: Chế độ production chặn tạo tài khoản demo với mật khẩu cố định. Vui lòng thiết lập SEED_ADMIN_USERNAME, SEED_ADMIN_EMAIL và SEED_ADMIN_PASSWORD (>= 12 ký tự) trong .env.',
                );
            }
            console.log(
                `[Production Seed] RBAC roles & permissions synchronized (${existingAdminCount} active admin account(s) already present).`,
            );
        }

        await prisma.$executeRawUnsafe(
            `SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), true);`,
        );
        await prisma.$executeRawUnsafe(
            `SELECT setval(pg_get_serial_sequence('products', 'id'), COALESCE((SELECT MAX(id) FROM products), 1000), true);`,
        );
        await prisma.$executeRawUnsafe(
            `SELECT setval(pg_get_serial_sequence('orders', 'id'), COALESCE((SELECT MAX(id) FROM orders), 1), true);`,
        );
        console.log('Production-safe seed completed successfully.');
        return;
    }

    console.warn(
        '[DEV DEMO SEED] Seeding local demo catalog & accounts. Do NOT expose demo credentials publicly.',
    );

    // 2. Categories
    const categoryById = new Map<string, (typeof CATEGORIES_SEED)[number]>();
    for (const cat of CATEGORIES_SEED) {
        categoryById.set(cat.id, cat);
        await prisma.category.upsert({
            where: { id: cat.id },
            update: { name: cat.name, note: cat.note, description: cat.description },
            create: { id: cat.id, name: cat.name, note: cat.note, description: cat.description },
        });
    }

    // 3. Users (Argon2id hashed demo passwords, or custom SEED_ADMIN_* if supplied)
    const effectiveAdmin = plan.customAdmin ?? {
        username: 'admin',
        email: 'admin@webshop.local',
        password: 'Admin@123456',
        fullname: 'Dương Hải Lưu',
    };

    const [adminHash, staffHash, userHash, demoCustHash] = await Promise.all([
        argon2.hash(effectiveAdmin.password, argonOpts),
        argon2.hash('Staff@123456', argonOpts),
        argon2.hash('User@123456', argonOpts),
        argon2.hash('Customer@123456', argonOpts),
    ]);

    const adminUser = await prisma.user.upsert({
        where: { username: effectiveAdmin.username },
        update: {
            fullname: effectiveAdmin.fullname,
            email: effectiveAdmin.email,
            passwordHash: adminHash,
            isActive: true,
        },
        create: {
            ...(effectiveAdmin.username === 'admin' ? { id: 1, legacyId: 1 } : {}),
            username: effectiveAdmin.username,
            passwordHash: adminHash,
            fullname: effectiveAdmin.fullname,
            email: effectiveAdmin.email,
            isActive: true,
        },
    });

    const staffUser = await prisma.user.upsert({
        where: { username: 'staff' },
        update: { fullname: 'Lê Thị Đậu', isActive: true },
        create: {
            id: 2,
            legacyId: 2,
            username: 'staff',
            passwordHash: staffHash,
            fullname: 'Lê Thị Đậu',
            email: 'staff@webshop.local',
            isActive: true,
        },
    });

    const normalUser = await prisma.user.upsert({
        where: { username: 'user' },
        update: { fullname: 'Nguyễn Văn Tèo', isActive: true },
        create: {
            id: 3,
            legacyId: 3,
            username: 'user',
            passwordHash: userHash,
            fullname: 'Nguyễn Văn Tèo',
            email: 'user@webshop.local',
            isActive: true,
        },
    });

    // Assign core roles
    for (const rId of [adminRole.id, staffRole.id, customerRole.id]) {
        await prisma.userRole.upsert({
            where: { userId_roleId: { userId: adminUser.id, roleId: rId } },
            update: {},
            create: { userId: adminUser.id, roleId: rId },
        });
    }
    for (const rId of [staffRole.id, customerRole.id]) {
        await prisma.userRole.upsert({
            where: { userId_roleId: { userId: staffUser.id, roleId: rId } },
            update: {},
            create: { userId: staffUser.id, roleId: rId },
        });
    }
    await prisma.userRole.upsert({
        where: { userId_roleId: { userId: normalUser.id, roleId: customerRole.id } },
        update: {},
        create: { userId: normalUser.id, roleId: customerRole.id },
    });

    for (const dc of DEMO_CUSTOMERS) {
        const u = await prisma.user.upsert({
            where: { username: dc.username },
            update: { fullname: dc.fullname },
            create: {
                id: dc.id,
                legacyId: dc.id,
                username: dc.username,
                passwordHash: demoCustHash,
                fullname: dc.fullname,
                email: dc.email,
                isActive: true,
            },
        });
        await prisma.userRole.upsert({
            where: { userId_roleId: { userId: u.id, roleId: customerRole.id } },
            update: {},
            create: { userId: u.id, roleId: customerRole.id },
        });
    }

    // 4. Products + Self-hosted WebP images in Garage
    const s3 = await createGarageClientIfAvailable();
    const productBucket = process.env.S3_BUCKET_PRODUCTS ?? 'product-images';

    for (const prod of PRODUCTS_SEED) {
        const cat = categoryById.get(prod.categoryId) ?? CATEGORIES_SEED[0];
        const normalizedName = removeVietnameseAccents(prod.name);
        const decimalPrice = new Prisma.Decimal(prod.price);

        const existing = await prisma.product.findUnique({ where: { id: prod.id } });
        let primaryMediaId = existing?.primaryMediaId ?? null;

        if (!primaryMediaId && s3) {
            const svgBuf = buildProductSvg(prod.name, cat.note, prod.price, cat.accent);
            const checksum = createHash('sha256').update(svgBuf).digest('hex');

            const [detailOut, thumbOut] = await Promise.all([
                sharp(svgBuf)
                    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 83 })
                    .toBuffer({ resolveWithObject: true }),
                sharp(svgBuf)
                    .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 80 })
                    .toBuffer({ resolveWithObject: true }),
            ]);

            const baseUuid = randomUUID();
            const detailKey = `products/${baseUuid}-detail.webp`;
            const thumbKey = `products/${baseUuid}-thumb.webp`;

            await Promise.all([
                s3.send(
                    new PutObjectCommand({
                        Bucket: productBucket,
                        Key: detailKey,
                        Body: detailOut.data,
                        ContentType: 'image/webp',
                    }),
                ),
                s3.send(
                    new PutObjectCommand({
                        Bucket: productBucket,
                        Key: thumbKey,
                        Body: thumbOut.data,
                        ContentType: 'image/webp',
                    }),
                ),
            ]);

            const detailMedia = await prisma.media.create({
                data: {
                    purpose: MediaPurposeEnum.PRODUCT,
                    variant: MediaVariantEnum.DETAIL,
                    bucket: productBucket,
                    objectKey: detailKey,
                    originalFilename: `product-${prod.id}.webp`,
                    mimeType: 'image/webp',
                    size: detailOut.data.length,
                    width: detailOut.info.width,
                    height: detailOut.info.height,
                    checksum,
                    isPrivate: false,
                    uploadedByUserId: adminUser.id,
                },
            });

            await prisma.media.create({
                data: {
                    parentMediaId: detailMedia.id,
                    purpose: MediaPurposeEnum.PRODUCT,
                    variant: MediaVariantEnum.THUMBNAIL,
                    bucket: productBucket,
                    objectKey: thumbKey,
                    originalFilename: `product-${prod.id}-thumb.webp`,
                    mimeType: 'image/webp',
                    size: thumbOut.data.length,
                    width: thumbOut.info.width,
                    height: thumbOut.info.height,
                    checksum,
                    isPrivate: false,
                    uploadedByUserId: adminUser.id,
                },
            });

            primaryMediaId = detailMedia.id;
        }

        const savedProd = await prisma.product.upsert({
            where: { id: prod.id },
            update: {
                name: prod.name,
                normalizedName,
                price: decimalPrice,
                quantity: prod.quantity,
                available: prod.available,
                categoryId: prod.categoryId,
                ...(primaryMediaId ? { primaryMediaId } : {}),
            },
            create: {
                id: prod.id,
                legacyId: prod.id,
                name: prod.name,
                normalizedName,
                price: decimalPrice,
                currency: 'USD',
                quantity: prod.quantity,
                available: prod.available,
                categoryId: prod.categoryId,
                primaryMediaId,
                createDate: new Date(prod.createDate),
            },
        });

        if (primaryMediaId) {
            await prisma.productImage.upsert({
                where: { productId_mediaId: { productId: savedProd.id, mediaId: primaryMediaId } },
                update: { isPrimary: true },
                create: {
                    productId: savedProd.id,
                    mediaId: primaryMediaId,
                    isPrimary: true,
                    sortOrder: 0,
                },
            });
        }
    }

    // 5. Demo Paid Order so Dashboard Revenue reflects actual PAID order revenue ($228.00)
    const existingOrdersCount = await prisma.order.count();
    if (existingOrdersCount === 0) {
        const p1001 = await prisma.product.findUniqueOrThrow({ where: { id: 1001 } });
        const p1002 = await prisma.product.findUniqueOrThrow({ where: { id: 1002 } });

        const demoOrder = await prisma.order.create({
            data: {
                id: 1,
                orderCode: 'WS-20250625-0001',
                userId: normalUser.id,
                address: 'Km 10 Đường Nguyễn Trãi, Phường Mỗ Lao, Quận Hà Đông, Hà Nội',
                country: 'Vietnam',
                postalCode: '100000',
                orderStatus: OrderStatusEnum.CONFIRMED,
                paymentStatus: PaymentStatusEnum.PAID,
                currency: 'USD',
                totalAmount: new Prisma.Decimal('228.00'),
                vnpayTransactionId: 'MOCK-TXN-0001',
                items: {
                    create: [
                        {
                            productId: p1001.id,
                            productNameSnapshot: p1001.name,
                            productImageSnapshot: p1001.primaryMediaId
                                ? `/api/v1/media/${p1001.primaryMediaId}`
                                : '/assets/img/logo.png',
                            unitPrice: new Prisma.Decimal('190.00'),
                            quantity: 1,
                            lineTotal: new Prisma.Decimal('190.00'),
                        },
                        {
                            productId: p1002.id,
                            productNameSnapshot: p1002.name,
                            productImageSnapshot: p1002.primaryMediaId
                                ? `/api/v1/media/${p1002.primaryMediaId}`
                                : '/assets/img/logo.png',
                            unitPrice: new Prisma.Decimal('19.00'),
                            quantity: 2,
                            lineTotal: new Prisma.Decimal('38.00'),
                        },
                    ],
                },
                payments: {
                    create: [
                        {
                            provider: PaymentProviderEnum.MOCK,
                            status: PaymentStatusEnum.PAID,
                            transactionRef: 'WS-20250625-0001-PAY1',
                            externalTransactionId: 'MOCK-TXN-0001',
                            amountUsd: new Prisma.Decimal('228.00'),
                            exchangeRateUsdToVnd: new Prisma.Decimal('25000.00'),
                            amountVnd: new Prisma.Decimal('5700000'),
                            responseCode: '00',
                            paidAt: new Date(),
                        },
                    ],
                },
            },
        });

        await prisma.inventoryTransaction.createMany({
            data: [
                {
                    productId: p1001.id,
                    orderId: demoOrder.id,
                    actorUserId: normalUser.id,
                    type: InventoryTxTypeEnum.COMMIT,
                    quantityDelta: -1,
                    balanceAfter: p1001.quantity,
                    note: `Committed demo order ${demoOrder.orderCode}`,
                },
                {
                    productId: p1002.id,
                    orderId: demoOrder.id,
                    actorUserId: normalUser.id,
                    type: InventoryTxTypeEnum.COMMIT,
                    quantityDelta: -2,
                    balanceAfter: p1002.quantity,
                    note: `Committed demo order ${demoOrder.orderCode}`,
                },
            ],
        });

        await prisma.auditLog.createMany({
            data: [
                {
                    actorUserId: adminUser.id,
                    action: 'SYSTEM_SEED',
                    entityType: 'Catalog',
                    entityId: 'initial',
                    metadata: {
                        productsSeeded: PRODUCTS_SEED.length,
                        categoriesSeeded: CATEGORIES_SEED.length,
                    },
                },
                {
                    actorUserId: normalUser.id,
                    action: 'ORDER_PAID',
                    entityType: 'Order',
                    entityId: String(demoOrder.id),
                    metadata: { orderCode: demoOrder.orderCode, totalAmountUsd: '228.00' },
                },
            ],
        });
    }

    // Synchronize PostgreSQL serial sequences
    await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), true);`,
    );
    await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('products', 'id'), COALESCE((SELECT MAX(id) FROM products), 1000), true);`,
    );
    await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('orders', 'id'), COALESCE((SELECT MAX(id) FROM orders), 1), true);`,
    );

    console.log('Seed completed successfully.');
}

if (!process.env.JEST_WORKER_ID) {
    main()
        .catch((err) => {
            console.error('Seed error:', err);
            process.exit(1);
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}
