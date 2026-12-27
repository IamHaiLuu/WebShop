import {
    BadRequestException,
    ConflictException,
    Controller,
    Delete,
    ForbiddenException,
    Get,
    Inject,
    Injectable,
    Logger,
    Module,
    NotFoundException,
    Param,
    ParseUUIDPipe,
    Post,
    Query,
    Req,
    Res,
    ServiceUnavailableException,
    UploadedFile,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { Media, MediaPurposeEnum, MediaVariantEnum } from '@prisma/client';
import { MediaDto, RoleCode } from '@webshop/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { loadAppEnv } from '../../config/env.config';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    RawResponse,
    type RequestWithAuth,
} from '../../common/decorators/auth.decorators';
import { AuditLogsService } from '../audit-logs/audit-logs.module';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.module';
import { ImageProcessingService } from './image-processing.service';

@Injectable()
export class MediaService {
    private readonly logger = new Logger(MediaService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
        private readonly imageProcessor: ImageProcessingService,
        private readonly auditLogs: AuditLogsService,
    ) {}

    private resolveBucket(purpose: MediaPurposeEnum): {
        bucket: string;
        prefix: string;
        isPrivate: boolean;
    } {
        const env = loadAppEnv();
        switch (purpose) {
            case MediaPurposeEnum.PRODUCT:
                return { bucket: env.S3_BUCKET_PRODUCTS, prefix: 'products', isPrivate: false };
            case MediaPurposeEnum.CATEGORY:
                return { bucket: env.S3_BUCKET_CATEGORIES, prefix: 'categories', isPrivate: false };
            case MediaPurposeEnum.AVATAR:
                return { bucket: env.S3_BUCKET_AVATARS, prefix: 'avatars', isPrivate: true };
            case MediaPurposeEnum.DOCUMENT:
                return { bucket: env.S3_BUCKET_DOCUMENTS, prefix: 'documents', isPrivate: true };
        }
    }

    toMediaDto(media: Media): MediaDto {
        const baseUrl = `/api/v1/media/${media.id}`;
        return {
            id: media.id,
            purpose: media.purpose,
            originalFilename: media.originalFilename,
            mimeType: media.mimeType,
            size: media.size,
            width: media.width,
            height: media.height,
            checksum: media.checksum,
            url: baseUrl,
            variants: {
                detail: `${baseUrl}?variant=detail`,
                thumbnail: `${baseUrl}?variant=thumbnail`,
                avatar: `${baseUrl}?variant=avatar`,
            },
            createdAt: media.createdAt.toISOString(),
        };
    }

    async uploadImage(
        file: Express.Multer.File | undefined,
        rawPurpose: string | undefined,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<MediaDto> {
        if (!file || !file.buffer) {
            throw new BadRequestException('Vui lòng đính kèm tệp hình ảnh (field "file").');
        }

        const purposeStr = (rawPurpose ?? 'PRODUCT').trim().toUpperCase();
        const purpose: 'PRODUCT' | 'CATEGORY' | 'AVATAR' =
            purposeStr === 'AVATAR' ? 'AVATAR' : purposeStr === 'CATEGORY' ? 'CATEGORY' : 'PRODUCT';

        const isStaffOrAdmin =
            actor.roles.includes(RoleCode.ADMIN) || actor.roles.includes(RoleCode.STAFF);
        if ((purpose === 'PRODUCT' || purpose === 'CATEGORY') && !isStaffOrAdmin) {
            throw new ForbiddenException(
                'Chỉ quản trị viên hoặc nhân viên mới được tải ảnh sản phẩm/danh mục.',
            );
        }

        const processed = await this.imageProcessor.validateAndProcess(file.buffer, purpose);
        const prismaPurpose = purpose as MediaPurposeEnum;
        const { bucket, prefix, isPrivate } = this.resolveBucket(prismaPurpose);

        // Check SHA-256 deduplication in the same purpose bucket
        const existingMedia = await this.prisma.media.findFirst({
            where: {
                checksum: processed.checksum,
                purpose: prismaPurpose,
                parentMediaId: null,
            },
        });

        if (existingMedia) {
            const stillInStorage = await this.storage.exists(
                existingMedia.bucket,
                existingMedia.objectKey,
            );
            if (stillInStorage) {
                return this.toMediaDto(existingMedia);
            }
        }

        const baseUuid = randomUUID();
        const primaryKey = `${prefix}/${baseUuid}-${processed.primary.variant.toLowerCase()}.${processed.primary.extension}`;
        const uploadedKeys: Array<{ bucket: string; key: string }> = [];

        try {
            await this.storage.upload({
                bucket,
                key: primaryKey,
                body: processed.primary.buffer,
                contentType: processed.primary.mimeType,
                metadata: { checksum: processed.checksum },
            });
            uploadedKeys.push({ bucket, key: primaryKey });

            const secondaryUploads: Array<{
                key: string;
                variant: MediaVariantEnum;
                mimeType: string;
                size: number;
                width: number;
                height: number;
            }> = [];

            for (const sec of processed.secondaryVariants) {
                const secKey = `${prefix}/${baseUuid}-${sec.variant.toLowerCase()}.${sec.extension}`;
                await this.storage.upload({
                    bucket,
                    key: secKey,
                    body: sec.buffer,
                    contentType: sec.mimeType,
                    metadata: { checksum: processed.checksum },
                });
                uploadedKeys.push({ bucket, key: secKey });
                secondaryUploads.push({
                    key: secKey,
                    variant: sec.variant as MediaVariantEnum,
                    mimeType: sec.mimeType,
                    size: sec.buffer.length,
                    width: sec.width,
                    height: sec.height,
                });
            }

            const safeOrigName = (file.originalname || 'upload.webp')
                .replace(/[^a-zA-Z0-9._-]/g, '_')
                .slice(0, 180);

            const createdPrimary = await this.prisma.$transaction(async (tx) => {
                const parent = await tx.media.create({
                    data: {
                        purpose: prismaPurpose,
                        variant: processed.primary.variant as MediaVariantEnum,
                        bucket,
                        objectKey: primaryKey,
                        originalFilename: safeOrigName,
                        mimeType: processed.primary.mimeType,
                        size: processed.primary.buffer.length,
                        width: processed.primary.width,
                        height: processed.primary.height,
                        checksum: processed.checksum,
                        isPrivate,
                        uploadedByUserId: actor.userId,
                    },
                });

                for (const sec of secondaryUploads) {
                    await tx.media.create({
                        data: {
                            parentMediaId: parent.id,
                            purpose: prismaPurpose,
                            variant: sec.variant,
                            bucket,
                            objectKey: sec.key,
                            originalFilename: safeOrigName,
                            mimeType: sec.mimeType,
                            size: sec.size,
                            width: sec.width,
                            height: sec.height,
                            checksum: processed.checksum,
                            isPrivate,
                            uploadedByUserId: actor.userId,
                        },
                    });
                }

                return parent;
            });

            await this.auditLogs.record({
                actorUserId: actor.userId,
                action: 'MEDIA_UPLOADED',
                entityType: 'Media',
                entityId: createdPrimary.id,
                metadata: {
                    purpose,
                    bucket,
                    size: createdPrimary.size,
                    width: createdPrimary.width,
                    height: createdPrimary.height,
                },
                ipAddress,
            });

            return this.toMediaDto(createdPrimary);
        } catch (err) {
            // Compensating cleanup: delete any uploaded objects if DB transaction or subsequent step failed
            for (const item of uploadedKeys) {
                try {
                    await this.storage.delete(item.bucket, item.key);
                } catch (cleanupErr) {
                    this.logger.error(
                        `Rollback cleanup failed for ${item.bucket}/${item.key}: ${(cleanupErr as Error).message}`,
                    );
                }
            }
            if (err instanceof BadRequestException || err instanceof ForbiddenException) {
                throw err;
            }
            this.logger.error(`Media upload failed: ${(err as Error).message}`);
            throw new ServiceUnavailableException(
                'Dịch vụ lưu trữ đối tượng (Garage) tạm thời không khả dụng.',
            );
        }
    }

    async resolveAndDownload(
        mediaId: string,
        requestedVariant: string | undefined,
        requester?: AuthenticatedSessionUser,
    ) {
        const media = await this.prisma.media.findUnique({
            where: { id: mediaId },
            include: { childVariants: true },
        });

        if (!media) {
            throw new NotFoundException('Không tìm thấy tệp hình ảnh.');
        }

        const requiresAuth =
            media.isPrivate ||
            media.purpose === MediaPurposeEnum.DOCUMENT ||
            media.purpose === MediaPurposeEnum.AVATAR;

        if (requiresAuth) {
            if (!requester) {
                throw new ForbiddenException(
                    'Ảnh tài khoản và tài liệu riêng tư yêu cầu đăng nhập.',
                );
            }
            const isAdmin = requester.roles.includes(RoleCode.ADMIN);
            const isStaff = requester.roles.includes(RoleCode.STAFF);
            const isUploader = media.uploadedByUserId === requester.userId;

            if (media.purpose === MediaPurposeEnum.AVATAR) {
                if (!isAdmin && !isStaff && !isUploader) {
                    const linkedOwner = await this.prisma.user.findFirst({
                        where: { id: requester.userId, avatarMediaId: media.id, deletedAt: null },
                        select: { id: true },
                    });
                    if (!linkedOwner) {
                        throw new ForbiddenException(
                            'Bạn không có quyền truy cập ảnh tài khoản này.',
                        );
                    }
                }
            } else if (!isAdmin && !isUploader) {
                throw new ForbiddenException('Bạn không có quyền truy cập tệp riêng tư này.');
            }
        }

        let target: Media = media;
        if (requestedVariant) {
            const upper = requestedVariant.trim().toUpperCase();
            const matchedChild = media.childVariants.find((c) => c.variant === upper);
            if (matchedChild) {
                target = matchedChild;
            }
        }

        try {
            const obj = await this.storage.download(target.bucket, target.objectKey);
            return {
                media: target,
                buffer: obj.buffer,
                contentType: target.mimeType || obj.contentType,
                etag: `"${target.checksum.slice(0, 24)}-${target.variant.toLowerCase()}"`,
                isPrivate: requiresAuth || target.isPrivate,
            };
        } catch (err) {
            this.logger.error(
                `Failed reading object ${target.bucket}/${target.objectKey}: ${(err as Error).message}`,
            );
            throw new ServiceUnavailableException('Không thể tải tệp từ Garage Object Storage.');
        }
    }

    async deleteMediaSafely(
        mediaId: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: boolean; message: string }> {
        const isStaffOrAdmin =
            actor.roles.includes(RoleCode.ADMIN) || actor.roles.includes(RoleCode.STAFF);
        if (!isStaffOrAdmin) {
            throw new ForbiddenException('Không có quyền xóa tệp media.');
        }

        const media = await this.prisma.media.findUnique({
            where: { id: mediaId },
            include: { childVariants: true },
        });
        if (!media) {
            throw new NotFoundException('Không tìm thấy bản ghi media.');
        }

        // Check active references so we NEVER delete an object still referenced by products/categories/users
        const [prodCount, prodImgCount, catCount, userCount] = await Promise.all([
            this.prisma.product.count({ where: { primaryMediaId: mediaId, deletedAt: null } }),
            this.prisma.productImage.count({ where: { mediaId, product: { deletedAt: null } } }),
            this.prisma.category.count({ where: { mediaId, deletedAt: null } }),
            this.prisma.user.count({ where: { avatarMediaId: mediaId, deletedAt: null } }),
        ]);

        const totalRefs = prodCount + prodImgCount + catCount + userCount;
        if (totalRefs > 0) {
            throw new ConflictException(
                `Không thể xóa ảnh đang được sử dụng bởi ${totalRefs} bản ghi khác.`,
            );
        }

        for (const child of media.childVariants) {
            await this.storage.delete(child.bucket, child.objectKey);
        }
        await this.storage.delete(media.bucket, media.objectKey);
        await this.prisma.media.delete({ where: { id: media.id } });

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'MEDIA_DELETED',
            entityType: 'Media',
            entityId: media.id,
            metadata: { bucket: media.bucket, objectKey: media.objectKey },
            ipAddress,
        });

        return { deleted: true, message: 'Đã xóa ảnh khỏi Garage thành công.' };
    }
}

@ApiTags('Media')
@Controller('media')
export class MediaController {
    constructor(private readonly mediaService: MediaService) {}

    @Post('upload')
    @ApiConsumes('multipart/form-data')
    @ApiOperation({ summary: 'Validate, optimize to WebP via Sharp, and store in Garage' })
    @UseInterceptors(
        FileInterceptor('file', {
            limits: { fileSize: 15 * 1024 * 1024 },
        }),
    )
    async upload(
        @UploadedFile() file: Express.Multer.File | undefined,
        @Query('purpose') purpose: string | undefined,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.mediaService.uploadImage(file, purpose, actor, req.ip);
    }

    @Public()
    @RawResponse()
    @Get(':id')
    @ApiOperation({ summary: 'Stream media image variant (thumbnail, detail, avatar)' })
    async streamMedia(
        @Param('id', ParseUUIDPipe) id: string,
        @Query('variant') variant: string | undefined,
        @CurrentUser() requester: AuthenticatedSessionUser | undefined,
        @Req() req: RequestWithAuth,
        @Res() res: Response,
    ): Promise<void> {
        const result = await this.mediaService.resolveAndDownload(id, variant, requester);

        if (req.headers['if-none-match'] === result.etag) {
            res.status(304).end();
            return;
        }

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Length', String(result.buffer.length));
        res.setHeader('ETag', result.etag);
        res.setHeader('X-Content-Type-Options', 'nosniff');

        if (result.isPrivate) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        }

        res.status(200).send(result.buffer);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete unreferenced media object safely' })
    async remove(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.mediaService.deleteMediaSafely(id, actor, req.ip);
    }
}

@Module({
    controllers: [MediaController],
    providers: [ImageProcessingService, MediaService],
    exports: [ImageProcessingService, MediaService],
})
export class MediaModule {}
