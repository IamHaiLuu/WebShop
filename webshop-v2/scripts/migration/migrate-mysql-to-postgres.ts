/**
 * WebShop 1.0 (MySQL) -> WebShop 2.0 (PostgreSQL + Garage) Safe Data Migration Script
 *
 * Features:
 * - Supports `--dry-run` (zero writes to PostgreSQL or Garage)
 * - Supports live MySQL source (`LEGACY_MYSQL_URL`) OR authorized SQL dump (`--sql-file <path>`)
 * - Never modifies source MySQL database and never deletes Cloudinary images
 * - Never imports plaintext passwords and NEVER logs passwords or password hashes
 * - Marks legacy accounts without strong bcrypt/argon2 hashes with `requiresPasswordReset = true`
 * - Migrates authorized local image files (`--authorized-images-dir <dir>`) via Sharp -> Garage
 * - Idempotent re-run safety (maps legacy IDs and uses deterministic upserts)
 * - Outputs detailed JSON + Markdown migration report
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import mysql from 'mysql2/promise';
import sharp from 'sharp';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { PrismaClient, Prisma, RoleCodeEnum, PaymentStatusEnum, OrderStatusEnum } from '@prisma/client';
import { LEGACY_ROLE_MAP } from '@webshop/contracts';
import { removeVietnameseAccents } from '@webshop/shared-utils';

interface LegacyRoleRow {
  id: string;
  name: string;
}

interface LegacyCategoryRow {
  id: string;
  name: string;
  note: string;
  description: string;
}

interface LegacyCustomerRow {
  id: number;
  username: string;
  password: string;
  fullname: string;
  email: string;
  photo: string | null;
  public_id: string | null;
}

interface LegacyAuthorityRow {
  id: number;
  customerId: number;
  roleId: string;
}

interface LegacyProductRow {
  id: number;
  name: string;
  image: string | null;
  public_id: string | null;
  price: number;
  quantity: number;
  createDate: string | Date;
  available: number | boolean;
  categoryId: string;
}

interface LegacyOrderRow {
  id: number;
  customerId: number;
  createDate: string | Date;
  address: string;
  paymentStatus: string | null;
  vnpayTransactionId: string | null;
  totalAmount: number | null;
}

interface LegacyOrderDetailRow {
  id: number;
  orderId: number;
  productId: number;
  price: number;
  quantity: number;
}

interface LegacyCartItemRow {
  customerId: number;
  product_id: number;
  quantity: number;
  price: number;
  added_date: string | Date;
}

interface LegacyFavoriteRow {
  customerId: number;
  productId: number;
  added_date: string | Date;
}

interface LegacyDataset {
  sourceLabel: string;
  roles: LegacyRoleRow[];
  categories: LegacyCategoryRow[];
  customers: LegacyCustomerRow[];
  authorities: LegacyAuthorityRow[];
  products: LegacyProductRow[];
  orders: LegacyOrderRow[];
  orderDetails: LegacyOrderDetailRow[];
  cartItems: LegacyCartItemRow[];
  favorites: LegacyFavoriteRow[];
}

export interface TableMigrationStats {
  sourceCount: number;
  migratedCount: number;
  skippedCount: number;
  errorCount: number;
}

export interface MigrationReport {
  startedAt: string;
  completedAt: string;
  dryRun: boolean;
  source: string;
  tables: Record<string, TableMigrationStats>;
  idMappings: {
    roles: Record<string, string>;
    usersCount: number;
    productsCount: number;
    ordersCount: number;
    migratedImagesToGarageCount?: number;
  };
  errors: Array<{ table: string; recordRef: string; reason: string }>;
  manualReview: {
    accountsRequiringPasswordReset: string[];
    usersWithoutExplicitRolesAssignedDefaultCustomer: string[];
    duplicateEmailsResolved: Array<{ username: string; originalEmail: string; Action: string }>;
    unmigratedExternalImages: Array<{ entity: string; id: string | number; imageRef: string; reason: string }>;
  };
}

function isStrongPasswordHash(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return (
    raw.startsWith('$argon2id$') ||
    raw.startsWith('$2a$') ||
    raw.startsWith('$2b$') ||
    raw.startsWith('$2y$')
  );
}

/**
 * Parses tuple values from standard MySQL `INSERT INTO Table (...) VALUES (...), (...);` statements
 * when migrating from an authorized `.sql` file without a running MySQL server.
 */
export function parseAuthorizedSqlDump(sqlContent: string, sourceLabel: string): LegacyDataset {
  const dataset: LegacyDataset = {
    sourceLabel,
    roles: [],
    categories: [],
    customers: [],
    authorities: [],
    products: [],
    orders: [],
    orderDetails: [],
    cartItems: [],
    favorites: [],
  };

  const insertRegex = /INSERT\s+INTO\s+([a-zA-Z0-9_`]+)\s*(?:\(([^)]+)\))?\s*VALUES\s*([\s\S]*?);/gi;
  let match: RegExpExecArray | null;

  while ((match = insertRegex.exec(sqlContent)) !== null) {
    const tableName = match[1].replace(/`/g, '').toLowerCase();
    const valuesBlock = match[3];
    const tuples = parseSqlTuples(valuesBlock);

    for (const tuple of tuples) {
      if (tableName === 'roles' && tuple.length >= 2) {
        dataset.roles.push({ id: String(tuple[0]), name: String(tuple[1]) });
      } else if (tableName === 'categories' && tuple.length >= 4) {
        dataset.categories.push({
          id: String(tuple[0]),
          name: String(tuple[1]),
          note: String(tuple[2] ?? ''),
          description: String(tuple[3] ?? ''),
        });
      } else if (tableName === 'customers' && tuple.length >= 6) {
        dataset.customers.push({
          id: Number(tuple[0]),
          username: String(tuple[1]),
          password: String(tuple[2] ?? ''),
          fullname: String(tuple[3] ?? ''),
          email: String(tuple[4] ?? ''),
          photo: tuple[5] !== null ? String(tuple[5]) : null,
          public_id: tuple[6] !== null && tuple[6] !== undefined ? String(tuple[6]) : null,
        });
      } else if (tableName === 'authorities' && tuple.length >= 3) {
        dataset.authorities.push({
          id: Number(tuple[0]),
          customerId: Number(tuple[1]),
          roleId: String(tuple[2]),
        });
      } else if (tableName === 'products' && tuple.length >= 9) {
        dataset.products.push({
          id: Number(tuple[0]),
          name: String(tuple[1]),
          image: tuple[2] !== null ? String(tuple[2]) : null,
          public_id: tuple[3] !== null ? String(tuple[3]) : null,
          price: Number(tuple[4]),
          quantity: Number(tuple[5]),
          createDate: String(tuple[6]),
          available: Number(tuple[7]) === 1 || tuple[7] === true,
          categoryId: String(tuple[8]),
        });
      } else if (tableName === 'orders' && tuple.length >= 7) {
        dataset.orders.push({
          id: Number(tuple[0]),
          customerId: Number(tuple[1]),
          createDate: String(tuple[2]),
          address: String(tuple[3]),
          paymentStatus: tuple[4] !== null ? String(tuple[4]) : 'PENDING',
          vnpayTransactionId: tuple[5] !== null ? String(tuple[5]) : null,
          totalAmount: tuple[6] !== null ? Number(tuple[6]) : null,
        });
      } else if (tableName === 'orderdetails' && tuple.length >= 5) {
        dataset.orderDetails.push({
          id: Number(tuple[0]),
          orderId: Number(tuple[1]),
          productId: Number(tuple[2]),
          price: Number(tuple[3]),
          quantity: Number(tuple[4]),
        });
      } else if (tableName === 'cartitems' && tuple.length >= 5) {
        dataset.cartItems.push({
          customerId: Number(tuple[0]),
          product_id: Number(tuple[1]),
          quantity: Number(tuple[2]),
          price: Number(tuple[3]),
          added_date: String(tuple[4]),
        });
      } else if (tableName === 'favorites' && tuple.length >= 3) {
        dataset.favorites.push({
          customerId: Number(tuple[0]),
          productId: Number(tuple[1]),
          added_date: String(tuple[2]),
        });
      }
    }
  }

  return dataset;
}

function parseSqlTuples(valuesBlock: string): Array<Array<string | number | boolean | null>> {
  const rows: Array<Array<string | number | boolean | null>> = [];
  let i = 0;
  const len = valuesBlock.length;

  while (i < len) {
    while (i < len && valuesBlock[i] !== '(') i++;
    if (i >= len) break;
    i++; // skip '('

    const currentRow: Array<string | number | boolean | null> = [];
    while (i < len) {
      while (i < len && /\s/.test(valuesBlock[i])) i++;
      if (valuesBlock[i] === ')') {
        i++;
        break;
      }

      if (valuesBlock[i] === "'") {
        i++;
        let str = '';
        while (i < len) {
          if (valuesBlock[i] === '\\' && i + 1 < len) {
            str += valuesBlock[i + 1];
            i += 2;
          } else if (valuesBlock[i] === "'" && valuesBlock[i + 1] === "'") {
            str += "'";
            i += 2;
          } else if (valuesBlock[i] === "'") {
            i++;
            break;
          } else {
            str += valuesBlock[i];
            i++;
          }
        }
        currentRow.push(str);
      } else {
        let token = '';
        while (i < len && valuesBlock[i] !== ',' && valuesBlock[i] !== ')') {
          token += valuesBlock[i];
          i++;
        }
        const trimmed = token.trim();
        if (/^null$/i.test(trimmed)) {
          currentRow.push(null);
        } else if (/^true$/i.test(trimmed)) {
          currentRow.push(true);
        } else if (/^false$/i.test(trimmed)) {
          currentRow.push(false);
        } else if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
          currentRow.push(Number(trimmed));
        } else {
          currentRow.push(trimmed);
        }
      }

      while (i < len && /\s/.test(valuesBlock[i])) i++;
      if (valuesBlock[i] === ',') {
        i++;
      }
    }
    rows.push(currentRow);
  }

  return rows;
}

async function readFromLiveMysql(mysqlUrl: string): Promise<LegacyDataset> {
  const conn = await mysql.createConnection({
    uri: mysqlUrl,
    charset: 'utf8mb4',
  });
  try {
    const [roles] = await conn.query('SELECT id, name FROM Roles');
    const [categories] = await conn.query('SELECT id, name, note, description FROM Categories');
    const [customers] = await conn.query(
      'SELECT id, username, password, fullname, email, photo, public_id FROM Customers',
    );
    const [authorities] = await conn.query('SELECT id, customerId, roleId FROM Authorities');
    const [products] = await conn.query(
      'SELECT id, name, image, public_id, price, quantity, createDate, available, categoryId FROM Products',
    );
    const [orders] = await conn.query(
      'SELECT id, customerId, createDate, address, paymentStatus, vnpayTransactionId, totalAmount FROM Orders',
    );
    const [orderDetails] = await conn.query(
      'SELECT id, orderId, productId, price, quantity FROM OrderDetails',
    );
    const [cartItems] = await conn.query(
      'SELECT customerId, product_id, quantity, price, added_date FROM CartItems',
    );
    const [favorites] = await conn.query(
      'SELECT customerId, productId, added_date FROM Favorites',
    );

    return {
      sourceLabel: 'live-mysql-connection',
      roles: roles as LegacyRoleRow[],
      categories: categories as LegacyCategoryRow[],
      customers: customers as LegacyCustomerRow[],
      authorities: authorities as LegacyAuthorityRow[],
      products: products as LegacyProductRow[],
      orders: orders as LegacyOrderRow[],
      orderDetails: orderDetails as LegacyOrderDetailRow[],
      cartItems: cartItems as LegacyCartItemRow[],
      favorites: favorites as LegacyFavoriteRow[],
    };
  } finally {
    await conn.end();
  }
}

export async function runLegacyMigration(options: {
  dryRun: boolean;
  sqlFilePath?: string;
  mysqlUrl?: string;
  authorizedImagesDir?: string;
  allowAuthorizedRemoteImages?: boolean;
  preserveDemoTestCredentials?: boolean;
  reportOutDir: string;
}): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();
  const prisma = options.dryRun ? null : new PrismaClient();

  let dataset: LegacyDataset;
  if (options.mysqlUrl) {
    dataset = await readFromLiveMysql(options.mysqlUrl);
  } else if (options.sqlFilePath) {
    const sqlText = await fs.readFile(options.sqlFilePath, 'utf8');
    dataset = parseAuthorizedSqlDump(sqlText, path.basename(options.sqlFilePath));
  } else {
    throw new Error('Either --mysql-url (LEGACY_MYSQL_URL) or --sql-file <path> must be provided.');
  }

  const report: MigrationReport = {
    startedAt,
    completedAt: '',
    dryRun: options.dryRun,
    source: dataset.sourceLabel,
    tables: {
      roles: { sourceCount: dataset.roles.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      categories: { sourceCount: dataset.categories.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      users: { sourceCount: dataset.customers.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      user_roles: { sourceCount: dataset.authorities.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      products: { sourceCount: dataset.products.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      orders: { sourceCount: dataset.orders.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      order_items: { sourceCount: dataset.orderDetails.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      cart_items: { sourceCount: dataset.cartItems.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
      wishlist_items: { sourceCount: dataset.favorites.length, migratedCount: 0, skippedCount: 0, errorCount: 0 },
    },
    idMappings: {
      roles: {},
      usersCount: 0,
      productsCount: 0,
      ordersCount: 0,
      migratedImagesToGarageCount: 0,
    },
    errors: [],
    manualReview: {
      accountsRequiringPasswordReset: [],
      usersWithoutExplicitRolesAssignedDefaultCustomer: [],
      duplicateEmailsResolved: [],
      unmigratedExternalImages: [],
    },
  };

  try {
    // 1. Roles
    const validRoleCodes = new Map<string, RoleCodeEnum>();
    const roleDbIds = new Map<RoleCodeEnum, string>();

    for (const r of dataset.roles) {
      const mapped = LEGACY_ROLE_MAP[r.id.toUpperCase()];
      if (!mapped) {
        report.tables.roles.errorCount++;
        report.errors.push({ table: 'roles', recordRef: r.id, reason: `Unknown legacy role code: ${r.id}` });
        continue;
      }
      const prismaCode = mapped as unknown as RoleCodeEnum;
      validRoleCodes.set(r.id.toUpperCase(), prismaCode);
      report.idMappings.roles[r.id] = prismaCode;

      if (!options.dryRun && prisma) {
        const saved = await prisma.role.upsert({
          where: { code: prismaCode },
          update: { name: r.name, legacyCode: r.id.toUpperCase() },
          create: {
            code: prismaCode,
            legacyCode: r.id.toUpperCase(),
            name: r.name,
            description: `Migrated from legacy role ${r.id}`,
          },
        });
        roleDbIds.set(prismaCode, saved.id);
      } else {
        roleDbIds.set(prismaCode, `dry-run-role-${prismaCode}`);
      }
      report.tables.roles.migratedCount++;
    }

    // 2. Categories
    const validCategoryIds = new Set<string>();
    for (const c of dataset.categories) {
      if (!c.id || !c.name) {
        report.tables.categories.errorCount++;
        report.errors.push({ table: 'categories', recordRef: String(c.id), reason: 'Missing category id or name' });
        continue;
      }
      if (validCategoryIds.has(c.id)) {
        report.tables.categories.skippedCount++;
        continue;
      }
      validCategoryIds.add(c.id);
      if (!options.dryRun && prisma) {
        await prisma.category.upsert({
          where: { id: c.id },
          update: { name: c.name, note: c.note ?? '', description: c.description ?? '' },
          create: { id: c.id, name: c.name, note: c.note ?? '', description: c.description ?? '' },
        });
      }
      report.tables.categories.migratedCount++;
    }

    // 3. Users (Customers) — NEVER import plaintext passwords!
    const seenUsernames = new Set<string>();
    const seenEmails = new Set<string>();
    const legacyCustomerToUserId = new Map<number, number>();

    if (!options.dryRun && prisma && dataset.customers.length > 0) {
      await prisma.user.updateMany({
        where: { legacyId: { in: dataset.customers.map((c) => c.id) } },
        data: { legacyId: null },
      });
    }

    const demoCredentialHashes = new Map<string, string>();
    if (!options.dryRun && options.preserveDemoTestCredentials) {
      const argonOpts = {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
      };
      demoCredentialHashes.set('admin', await argon2.hash('Admin@123456', argonOpts));
      demoCredentialHashes.set('staff', await argon2.hash('Staff@123456', argonOpts));
      demoCredentialHashes.set('user', await argon2.hash('User@123456', argonOpts));
    }

    for (const cust of dataset.customers) {
      if (!cust.username || !cust.email) {
        report.tables.users.errorCount++;
        report.errors.push({
          table: 'users',
          recordRef: String(cust.id),
          reason: 'Missing username or email',
        });
        continue;
      }
      const normUser = cust.username.trim();
      const lowerUser = normUser.toLowerCase();
      if (seenUsernames.has(lowerUser)) {
        report.tables.users.skippedCount++;
        report.errors.push({
          table: 'users',
          recordRef: `${cust.id}:${normUser}`,
          reason: 'Duplicate username skipped',
        });
        continue;
      }
      seenUsernames.add(lowerUser);

      let safeEmail = cust.email.trim().toLowerCase();
      if (seenEmails.has(safeEmail)) {
        const [localPart, domainPart] = safeEmail.split('@');
        const deduplicated = `${localPart}+legacy${cust.id}@${domainPart ?? 'localhost.invalid'}`;
        report.manualReview.duplicateEmailsResolved.push({
          username: normUser,
          originalEmail: safeEmail,
          Action: `Renamed to ${deduplicated} to satisfy UNIQUE(email)`,
        });
        safeEmail = deduplicated;
      }
      seenEmails.add(safeEmail);

      const isPreservedDemoAccount =
        Boolean(options.preserveDemoTestCredentials) &&
        ['admin', 'staff', 'user'].includes(lowerUser);
      const hasSafeHash = isStrongPasswordHash(cust.password);
      const passwordHashToStore = hasSafeHash
        ? cust.password
        : isPreservedDemoAccount
          ? (demoCredentialHashes.get(lowerUser) ?? null)
          : null;
      const requiresReset = !hasSafeHash && !isPreservedDemoAccount;

      if (requiresReset) {
        report.manualReview.accountsRequiringPasswordReset.push(normUser);
      }

      if (cust.photo && cust.photo.startsWith('http')) {
        report.manualReview.unmigratedExternalImages.push({
          entity: 'users',
          id: cust.id,
          imageRef: cust.photo,
          reason: 'External URL recorded without unauthorized download; local avatar fallback applied',
        });
      }

      if (!options.dryRun && prisma) {
        const existingUser = await prisma.user.findFirst({
          where: {
            OR: [{ legacyId: cust.id }, { username: normUser }, { email: safeEmail }],
          },
        });
        const saved = existingUser
          ? await prisma.user.update({
              where: { id: existingUser.id },
              data: {
                legacyId: cust.id,
                username: normUser,
                fullname: cust.fullname || normUser,
                email: safeEmail,
                legacyPhotoUrl: cust.photo,
                passwordHash: passwordHashToStore,
                requiresPasswordReset: requiresReset,
                isActive: true,
                deletedAt: null,
              },
            })
          : await prisma.user.create({
              data: {
                legacyId: cust.id,
                username: normUser,
                passwordHash: passwordHashToStore,
                fullname: cust.fullname || normUser,
                email: safeEmail,
                legacyPhotoUrl: cust.photo,
                requiresPasswordReset: requiresReset,
                isActive: true,
              },
            });
        legacyCustomerToUserId.set(cust.id, saved.id);
      } else {
        legacyCustomerToUserId.set(cust.id, cust.id);
      }
      report.tables.users.migratedCount++;
    }
    report.idMappings.usersCount = legacyCustomerToUserId.size;

    // 4. Authorities -> UserRoles
    const seenUserRolePairs = new Set<string>();
    const usersWithAnyRole = new Set<number>();

    for (const auth of dataset.authorities) {
      const targetUserId = legacyCustomerToUserId.get(auth.customerId);
      const mappedRole = validRoleCodes.get(auth.roleId.toUpperCase());
      if (!targetUserId || !mappedRole) {
        report.tables.user_roles.errorCount++;
        report.errors.push({
          table: 'user_roles',
          recordRef: String(auth.id),
          reason: `Broken FK: customerId=${auth.customerId} or roleId=${auth.roleId}`,
        });
        continue;
      }

      const pairKey = `${targetUserId}:${mappedRole}`;
      if (seenUserRolePairs.has(pairKey)) {
        report.tables.user_roles.skippedCount++;
        continue;
      }
      seenUserRolePairs.add(pairKey);
      usersWithAnyRole.add(targetUserId);

      const targetRoleId = roleDbIds.get(mappedRole);
      if (!options.dryRun && prisma && targetRoleId) {
        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: targetUserId, roleId: targetRoleId } },
          update: { legacyId: auth.id },
          create: {
            legacyId: auth.id,
            userId: targetUserId,
            roleId: targetRoleId,
          },
        });
      }
      report.tables.user_roles.migratedCount++;
    }

    // Assign default CUSTOMER role to legacy accounts missing an explicit Authorities row
    const customerRoleId = roleDbIds.get(RoleCodeEnum.CUSTOMER);
    for (const cust of dataset.customers) {
      const uid = legacyCustomerToUserId.get(cust.id);
      if (uid && !usersWithAnyRole.has(uid)) {
        report.manualReview.usersWithoutExplicitRolesAssignedDefaultCustomer.push(cust.username);
        if (!options.dryRun && prisma && customerRoleId) {
          await prisma.userRole.upsert({
            where: { userId_roleId: { userId: uid, roleId: customerRoleId } },
            update: {},
            create: { userId: uid, roleId: customerRoleId },
          });
        }
      }
    }

    // 5. Products (+ authorized local or owner-authorized remote image migration into Garage)
    const legacyProductToId = new Map<number, number>();
    const productSnapshotMap = new Map<number, { name: string; image: string; price: string }>();

    if (!options.dryRun && prisma && dataset.products.length > 0) {
      await prisma.product.updateMany({
        where: { legacyId: { in: dataset.products.map((p) => p.id) } },
        data: { legacyId: null },
      });
    }

    const shouldMigrateImages = Boolean(
      options.authorizedImagesDir || options.allowAuthorizedRemoteImages,
    );
    const s3 =
      !options.dryRun && shouldMigrateImages
        ? new S3Client({
            endpoint: process.env.S3_ENDPOINT ?? 'http://127.0.0.1:3900',
            region: process.env.S3_REGION ?? 'garage',
            forcePathStyle: true,
            credentials: {
              accessKeyId: process.env.S3_ACCESS_KEY ?? '',
              secretAccessKey: process.env.S3_SECRET_KEY ?? '',
            },
          })
        : null;

    async function storeAuthorizedBufferInGarage(
      rawBuf: Buffer,
      originalFilename: string,
    ): Promise<string | null> {
      if (options.dryRun || !prisma || !s3) return null;
      const checksum = createHash('sha256').update(rawBuf).digest('hex');
      const existingMedia = await prisma.media.findFirst({
        where: {
          checksum,
          purpose: 'PRODUCT',
          variant: 'DETAIL',
          parentMediaId: null,
        },
      });
      if (existingMedia) {
        return existingMedia.id;
      }

      const [detailBuf, thumbBuf] = await Promise.all([
        sharp(rawBuf)
          .rotate()
          .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 83 })
          .toBuffer({ resolveWithObject: true }),
        sharp(rawBuf)
          .rotate()
          .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer({ resolveWithObject: true }),
      ]);

      const baseUuid = randomUUID();
      const detailKey = `products/migrated/${baseUuid}-detail.webp`;
      const thumbKey = `products/migrated/${baseUuid}-thumb.webp`;
      const bucket = process.env.S3_BUCKET_PRODUCTS ?? 'product-images';

      await Promise.all([
        s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: detailKey,
            Body: detailBuf.data,
            ContentType: 'image/webp',
          }),
        ),
        s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: thumbKey,
            Body: thumbBuf.data,
            ContentType: 'image/webp',
          }),
        ),
      ]);

      const mediaRow = await prisma.media.create({
        data: {
          purpose: 'PRODUCT',
          variant: 'DETAIL',
          bucket,
          objectKey: detailKey,
          originalFilename,
          mimeType: 'image/webp',
          size: detailBuf.data.length,
          width: detailBuf.info.width,
          height: detailBuf.info.height,
          checksum,
          isPrivate: false,
          childVariants: {
            create: [
              {
                purpose: 'PRODUCT',
                variant: 'THUMBNAIL',
                bucket,
                objectKey: thumbKey,
                originalFilename,
                mimeType: 'image/webp',
                size: thumbBuf.data.length,
                width: thumbBuf.info.width,
                height: thumbBuf.info.height,
                checksum,
                isPrivate: false,
              },
            ],
          },
        },
      });
      report.idMappings.migratedImagesToGarageCount =
        (report.idMappings.migratedImagesToGarageCount ?? 0) + 1;
      return mediaRow.id;
    }

    // Pre-fetch authorized remote images with bounded concurrency (6) if enabled
    const prefetchedRemoteBuffers = new Map<number, { buf: Buffer; filename: string }>();
    if (!options.dryRun && options.allowAuthorizedRemoteImages) {
      const remoteProducts = dataset.products.filter(
        (p) => p.image && /^https?:\/\//i.test(p.image),
      );
      const concurrency = 6;
      for (let i = 0; i < remoteProducts.length; i += concurrency) {
        const chunk = remoteProducts.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async (p) => {
            try {
              const res = await fetch(p.image!, { signal: AbortSignal.timeout(20000) });
              if (!res.ok) return;
              const arrBuf = await res.arrayBuffer();
              if (arrBuf.byteLength > 0 && arrBuf.byteLength <= 15 * 1024 * 1024) {
                const urlObj = new URL(p.image!);
                const filename = path.basename(urlObj.pathname) || `product-${p.id}.webp`;
                prefetchedRemoteBuffers.set(p.id, {
                  buf: Buffer.from(arrBuf),
                  filename,
                });
              }
            } catch {
              // Network/404 handled cleanly below in manualReview
            }
          }),
        );
      }
    }

    for (const prod of dataset.products) {
      if (!validCategoryIds.has(prod.categoryId)) {
        report.tables.products.errorCount++;
        report.errors.push({
          table: 'products',
          recordRef: String(prod.id),
          reason: `Missing FK categoryId=${prod.categoryId}`,
        });
        continue;
      }
      if (prod.price < 0 || prod.quantity < 0) {
        report.tables.products.errorCount++;
        report.errors.push({
          table: 'products',
          recordRef: String(prod.id),
          reason: `Negative price (${prod.price}) or quantity (${prod.quantity})`,
        });
        continue;
      }

      const decimalPrice = new Prisma.Decimal(Number(prod.price).toFixed(2));
      const normalizedName = removeVietnameseAccents(prod.name);
      const parsedCreateDate = prod.createDate ? new Date(prod.createDate) : new Date();
      const safeCreateDate = Number.isNaN(parsedCreateDate.getTime()) ? new Date() : parsedCreateDate;

      let migratedMediaId: string | null = null;
      if (options.authorizedImagesDir && prod.public_id) {
        const candidatePath = path.join(options.authorizedImagesDir, path.basename(prod.public_id));
        try {
          const rawBuf = await fs.readFile(candidatePath);
          migratedMediaId = await storeAuthorizedBufferInGarage(
            rawBuf,
            path.basename(candidatePath),
          );
        } catch {
          // fallback to remote if authorized, else record for manual review
        }
      }

      if (!migratedMediaId && options.allowAuthorizedRemoteImages) {
        const prefetched = prefetchedRemoteBuffers.get(prod.id);
        if (prefetched) {
          try {
            migratedMediaId = await storeAuthorizedBufferInGarage(
              prefetched.buf,
              prefetched.filename,
            );
          } catch {
            // corrupted image handled below
          }
        }
      }

      if (!migratedMediaId && prod.image) {
        report.manualReview.unmigratedExternalImages.push({
          entity: 'products',
          id: prod.id,
          imageRef: prod.image,
          reason: options.allowAuthorizedRemoteImages
            ? 'Remote URL unreachable or invalid image format during migration'
            : 'External image URL not downloaded automatically without local authorized asset file',
        });
      }

      if (!options.dryRun && prisma) {
        const existingProd = await prisma.product.findFirst({
          where: { OR: [{ legacyId: prod.id }, { id: prod.id }] },
        });
        const saved = existingProd
          ? await prisma.product.update({
              where: { id: existingProd.id },
              data: {
                legacyId: prod.id,
                name: prod.name,
                normalizedName,
                price: decimalPrice,
                quantity: prod.quantity,
                available: Boolean(prod.available),
                categoryId: prod.categoryId,
                createDate: safeCreateDate,
                deletedAt: null,
                legacyImageUrl: prod.image,
                legacyPublicId: prod.public_id,
                ...(migratedMediaId ? { primaryMediaId: migratedMediaId } : {}),
              },
            })
          : await prisma.product.create({
              data: {
                id: prod.id,
                legacyId: prod.id,
                name: prod.name,
                normalizedName,
                price: decimalPrice,
                currency: 'USD',
                quantity: prod.quantity,
                available: Boolean(prod.available),
                categoryId: prod.categoryId,
                primaryMediaId: migratedMediaId,
                legacyImageUrl: prod.image,
                legacyPublicId: prod.public_id,
                createDate: safeCreateDate,
              },
            });
        legacyProductToId.set(prod.id, saved.id);
      } else {
        legacyProductToId.set(prod.id, prod.id);
      }

      productSnapshotMap.set(prod.id, {
        name: prod.name,
        image: migratedMediaId ? `/api/v1/media/${migratedMediaId}` : prod.image ?? '/assets/img/logo.png',
        price: decimalPrice.toFixed(2),
      });
      report.tables.products.migratedCount++;
    }
    report.idMappings.productsCount = legacyProductToId.size;

    // 6. Orders & 7. OrderDetails
    const detailsByOrder = new Map<number, LegacyOrderDetailRow[]>();
    for (const d of dataset.orderDetails) {
      const arr = detailsByOrder.get(d.orderId) ?? [];
      arr.push(d);
      detailsByOrder.set(d.orderId, arr);
    }

    const legacyOrderToId = new Map<number, number>();
    for (const ord of dataset.orders) {
      const targetUserId = legacyCustomerToUserId.get(ord.customerId);
      if (!targetUserId) {
        report.tables.orders.errorCount++;
        report.errors.push({
          table: 'orders',
          recordRef: String(ord.id),
          reason: `Missing FK customerId=${ord.customerId}`,
        });
        continue;
      }

      const details = detailsByOrder.get(ord.id) ?? [];
      const computedSum = details.reduce((acc, item) => acc + Number(item.price) * Number(item.quantity), 0);
      const totalAmount = new Prisma.Decimal(
        Number(ord.totalAmount !== null && ord.totalAmount !== undefined ? ord.totalAmount : computedSum).toFixed(2),
      );
      const rawPayStatus = (ord.paymentStatus ?? 'PENDING').toUpperCase();
      const paymentStatus: PaymentStatusEnum =
        rawPayStatus === 'PAID'
          ? PaymentStatusEnum.PAID
          : rawPayStatus === 'FAILED'
            ? PaymentStatusEnum.FAILED
            : rawPayStatus === 'CANCELLED'
              ? PaymentStatusEnum.CANCELLED
              : PaymentStatusEnum.PENDING;
      const orderStatus: OrderStatusEnum =
        paymentStatus === PaymentStatusEnum.PAID ? OrderStatusEnum.CONFIRMED : OrderStatusEnum.PENDING;

      const orderCode = `WS-LEGACY-${String(ord.id).padStart(6, '0')}`;
      const createdAt = ord.createDate ? new Date(ord.createDate) : new Date();

      if (!options.dryRun && prisma) {
        const savedOrder = await prisma.order.upsert({
          where: { legacyId: BigInt(ord.id) },
          update: {
            address: ord.address,
            paymentStatus,
            orderStatus,
            totalAmount,
            vnpayTransactionId: ord.vnpayTransactionId,
          },
          create: {
            id: ord.id,
            legacyId: BigInt(ord.id),
            orderCode,
            userId: targetUserId,
            address: ord.address,
            paymentStatus,
            orderStatus,
            currency: 'USD',
            totalAmount,
            vnpayTransactionId: ord.vnpayTransactionId,
            createdAt: Number.isNaN(createdAt.getTime()) ? new Date() : createdAt,
          },
        });
        legacyOrderToId.set(ord.id, savedOrder.id);
      } else {
        legacyOrderToId.set(ord.id, ord.id);
      }
      report.tables.orders.migratedCount++;
    }
    report.idMappings.ordersCount = legacyOrderToId.size;

    for (const detail of dataset.orderDetails) {
      const targetOrderId = legacyOrderToId.get(detail.orderId);
      if (!targetOrderId) {
        report.tables.order_items.errorCount++;
        report.errors.push({
          table: 'order_items',
          recordRef: String(detail.id),
          reason: `Missing FK orderId=${detail.orderId}`,
        });
        continue;
      }
      const targetProductId = legacyProductToId.get(detail.productId) ?? null;
      const snap = productSnapshotMap.get(detail.productId);
      const unitPrice = new Prisma.Decimal(Number(detail.price).toFixed(2));
      const lineTotal = unitPrice.mul(detail.quantity);

      if (!options.dryRun && prisma) {
        await prisma.orderItem.upsert({
          where: { legacyId: BigInt(detail.id) },
          update: {
            quantity: detail.quantity,
            unitPrice,
            lineTotal,
          },
          create: {
            legacyId: BigInt(detail.id),
            orderId: targetOrderId,
            productId: targetProductId,
            productNameSnapshot: snap?.name ?? `Legacy Product #${detail.productId}`,
            productImageSnapshot: snap?.image ?? '/assets/img/logo.png',
            unitPrice,
            quantity: detail.quantity,
            lineTotal,
          },
        });
      }
      report.tables.order_items.migratedCount++;
    }

    // 8. CartItems
    const seenCartKeys = new Set<string>();
    for (const ci of dataset.cartItems) {
      const uid = legacyCustomerToUserId.get(ci.customerId);
      const pid = legacyProductToId.get(ci.product_id);
      if (!uid || !pid || ci.quantity <= 0) {
        report.tables.cart_items.errorCount++;
        report.errors.push({
          table: 'cart_items',
          recordRef: `${ci.customerId}:${ci.product_id}`,
          reason: 'Invalid FK or non-positive quantity',
        });
        continue;
      }
      const key = `${uid}:${pid}`;
      if (seenCartKeys.has(key)) {
        report.tables.cart_items.skippedCount++;
        continue;
      }
      seenCartKeys.add(key);

      if (!options.dryRun && prisma) {
        const cart = await prisma.cart.upsert({
          where: { userId: uid },
          update: {},
          create: { userId: uid },
        });
        const unitPrice = new Prisma.Decimal(Number(ci.price).toFixed(2));
        await prisma.cartItem.upsert({
          where: { cartId_productId: { cartId: cart.id, productId: pid } },
          update: { quantity: ci.quantity, unitPrice },
          create: { cartId: cart.id, productId: pid, quantity: ci.quantity, unitPrice },
        });
      }
      report.tables.cart_items.migratedCount++;
    }

    // 9. Favorites -> WishlistItems
    const seenFavKeys = new Set<string>();
    for (const fav of dataset.favorites) {
      const uid = legacyCustomerToUserId.get(fav.customerId);
      const pid = legacyProductToId.get(fav.productId);
      if (!uid || !pid) {
        report.tables.wishlist_items.errorCount++;
        report.errors.push({
          table: 'wishlist_items',
          recordRef: `${fav.customerId}:${fav.productId}`,
          reason: 'Invalid customerId or productId FK',
        });
        continue;
      }
      const key = `${uid}:${pid}`;
      if (seenFavKeys.has(key)) {
        report.tables.wishlist_items.skippedCount++;
        continue;
      }
      seenFavKeys.add(key);

      if (!options.dryRun && prisma) {
        await prisma.wishlistItem.upsert({
          where: { userId_productId: { userId: uid, productId: pid } },
          update: {},
          create: { userId: uid, productId: pid },
        });
      }
      report.tables.wishlist_items.migratedCount++;
    }

    // Reset PostgreSQL sequences after explicit legacy ID inserts
    if (!options.dryRun && prisma) {
      await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), true);`,
      );
      await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('products', 'id'), COALESCE((SELECT MAX(id) FROM products), 1000), true);`,
      );
      await prisma.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('orders', 'id'), COALESCE((SELECT MAX(id) FROM orders), 1), true);`,
      );
    }

    report.completedAt = new Date().toISOString();

    await fs.mkdir(options.reportOutDir, { recursive: true });
    const modeTag = options.dryRun ? 'dry-run' : 'executed';
    const jsonPath = path.join(options.reportOutDir, `migration-report-${modeTag}.json`);
    const mdPath = path.join(options.reportOutDir, `migration-report-${modeTag}.md`);

    await fs.writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8');
    await fs.writeFile(mdPath, renderMarkdownReport(report), 'utf8');

    return report;
  } finally {
    if (prisma) {
      await prisma.$disconnect();
    }
  }
}

function renderMarkdownReport(report: MigrationReport): string {
  const rows = Object.entries(report.tables)
    .map(
      ([table, s]) =>
        `| \`${table}\` | ${s.sourceCount} | ${s.migratedCount} | ${s.skippedCount} | ${s.errorCount} |`,
    )
    .join('\n');

  return `# Báo Cáo Chuyển Đổi Dữ Liệu (MySQL → PostgreSQL)

- **Chế độ chạy**: \`${report.dryRun ? 'DRY-RUN (Không ghi DB)' : 'EXECUTED'}\`
- **Nguồn dữ liệu**: \`${report.source}\`
- **Bắt đầu**: \`${report.startedAt}\`
- **Hoàn thành**: \`${report.completedAt}\`
- **Số ảnh đã chuyển đổi sang WebP lưu vào Garage**: \`${report.idMappings.migratedImagesToGarageCount ?? 0}\`

## 1. Thống Kê Số Lượng Bản Ghi Theo Bảng

| Bảng đích | Số bản ghi nguồn | Đã chuyển đổi | Bỏ qua (Trùng lặp) | Lỗi |
| :--- | :-: | :-: | :-: | :-: |
${rows}

## 2. Danh Sách Lỗi (${report.errors.length})

${
  report.errors.length === 0
    ? '- Không phát hiện lỗi khóa ngoại hoặc dữ liệu hỏng.'
    : report.errors.map((e) => `- \`${e.table}\` [\`${e.recordRef}\`]: ${e.reason}`).join('\n')
}

## 3. Dữ Liệu Cần Kiểm Tra Thủ Công

- **Tài khoản legacy không có mật khẩu hash an toàn (đã chặn import plaintext & bật \`requires_password_reset = true\`)**: ${report.manualReview.accountsRequiringPasswordReset.length} tài khoản (${report.manualReview.accountsRequiringPasswordReset.join(', ') || 'Không có'}).
- **Tài khoản thiếu bản ghi phân quyền gốc (đã gán mặc định \`CUSTOMER\`)**: ${report.manualReview.usersWithoutExplicitRolesAssignedDefaultCustomer.join(', ') || 'Không có'}.
- **Ảnh bên ngoài chưa có file nguồn được cấp quyền local để chuyển vào Garage**: ${report.manualReview.unmigratedExternalImages.length} bản ghi (đã ghi nhận chi tiết trong file JSON báo cáo, không tự ý tải hay xóa ảnh trên Cloudinary).
`;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const allowAuthorizedRemoteImages = args.includes('--allow-authorized-remote-images');
  const preserveDemoTestCredentials = args.includes('--preserve-demo-test-credentials');
  const sqlFileIdx = args.indexOf('--sql-file');
  const sqlFilePath =
    sqlFileIdx >= 0 && args[sqlFileIdx + 1]
      ? path.resolve(process.cwd(), args[sqlFileIdx + 1])
      : undefined;
  const imgDirIdx = args.indexOf('--authorized-images-dir');
  const authorizedImagesDir =
    imgDirIdx >= 0 && args[imgDirIdx + 1]
      ? path.resolve(process.cwd(), args[imgDirIdx + 1])
      : undefined;
  const reportDirIdx = args.indexOf('--report-dir');
  const mysqlUrl = process.env.LEGACY_MYSQL_URL || undefined;
  const reportOutDir =
    reportDirIdx >= 0 && args[reportDirIdx + 1]
      ? path.resolve(process.cwd(), args[reportDirIdx + 1])
      : path.resolve(__dirname, '../../docs/migration-reports');

  runLegacyMigration({
    dryRun,
    sqlFilePath,
    mysqlUrl,
    authorizedImagesDir,
    allowAuthorizedRemoteImages,
    preserveDemoTestCredentials,
    reportOutDir,
  })
    .then((rep) => {
      console.log(
        `Migration finished (${rep.dryRun ? 'DRY-RUN' : 'LIVE'}): users=${rep.tables.users.migratedCount}, products=${rep.tables.products.migratedCount}, garageImages=${rep.idMappings.migratedImagesToGarageCount ?? 0}, errors=${rep.errors.length}`,
      );
    })
    .catch((err) => {
      console.error('Migration failed:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
