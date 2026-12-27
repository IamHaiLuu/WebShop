import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { loadAppEnv } from '../../../config/env.config';

export type DetectedImageFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif';

export interface ProcessedVariantBuffer {
    variant: 'DETAIL' | 'THUMBNAIL' | 'AVATAR' | 'ORIGINAL';
    buffer: Buffer;
    mimeType: string;
    extension: string;
    width: number;
    height: number;
}

export interface ProcessedImageBundle {
    checksum: string;
    detectedFormat: DetectedImageFormat;
    originalWidth: number;
    originalHeight: number;
    primary: ProcessedVariantBuffer;
    secondaryVariants: ProcessedVariantBuffer[];
}

@Injectable()
export class ImageProcessingService {
    /**
     * Verifies real image magic bytes rather than trusting HTTP Content-Type headers.
     */
    detectMagicBytes(buffer: Buffer): DetectedImageFormat | null {
        if (!buffer || buffer.length < 12) {
            return null;
        }
        // JPEG: FF D8 FF
        if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
            return 'jpeg';
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (
            buffer[0] === 0x89 &&
            buffer[1] === 0x50 &&
            buffer[2] === 0x4e &&
            buffer[3] === 0x47 &&
            buffer[4] === 0x0d &&
            buffer[5] === 0x0a &&
            buffer[6] === 0x1a &&
            buffer[7] === 0x0a
        ) {
            return 'png';
        }
        // GIF: GIF87a or GIF89a
        const head6 = buffer.subarray(0, 6).toString('ascii');
        if (head6 === 'GIF87a' || head6 === 'GIF89a') {
            return 'gif';
        }
        // WEBP: RIFF....WEBP
        if (
            buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
            buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        ) {
            return 'webp';
        }
        // AVIF: ....ftypavif / avis
        if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
            const brand = buffer.subarray(8, 12).toString('ascii');
            if (brand === 'avif' || brand === 'avis') {
                return 'avif';
            }
        }
        return null;
    }

    async validateAndProcess(
        rawBuffer: Buffer,
        purpose: 'PRODUCT' | 'CATEGORY' | 'AVATAR',
    ): Promise<ProcessedImageBundle> {
        const env = loadAppEnv();

        if (!rawBuffer || rawBuffer.length === 0) {
            throw new BadRequestException('Tệp tải lên đang trống.');
        }

        if (rawBuffer.length > env.IMAGE_MAX_UPLOAD_BYTES) {
            const maxMb = Math.round(env.IMAGE_MAX_UPLOAD_BYTES / (1024 * 1024));
            throw new BadRequestException(
                `Kích thước ảnh vượt quá giới hạn cho phép (${maxMb}MB).`,
            );
        }

        const detectedFormat = this.detectMagicBytes(rawBuffer);
        if (!detectedFormat) {
            throw new BadRequestException(
                'Định dạng tệp không hợp lệ. Chỉ chấp nhận ảnh thực tế thuộc định dạng JPEG, PNG, WebP, GIF hoặc AVIF.',
            );
        }

        let metadata: Metadata;
        try {
            metadata = await sharp(rawBuffer, {
                limitInputPixels: env.IMAGE_MAX_PIXELS,
                failOn: 'error',
            }).metadata();
        } catch (err) {
            const msg = (err as Error).message || '';
            if (msg.toLowerCase().includes('pixel limit')) {
                throw new BadRequestException('Độ phân giải ảnh vượt quá giới hạn pixel an toàn.');
            }
            throw new BadRequestException('Tệp ảnh bị hỏng hoặc không thể giải mã an toàn.');
        }

        if (!metadata.width || !metadata.height) {
            throw new BadRequestException('Không đọc được kích thước khung hình của tệp ảnh.');
        }

        if (metadata.width * metadata.height > env.IMAGE_MAX_PIXELS) {
            throw new BadRequestException('Tổng số pixel của ảnh vượt quá ngưỡng an toàn.');
        }

        const checksum = createHash('sha256').update(rawBuffer).digest('hex');

        if (purpose === 'AVATAR') {
            const avatarOut = await sharp(rawBuffer, { limitInputPixels: env.IMAGE_MAX_PIXELS })
                .rotate() // auto EXIF orientation
                .resize(env.IMAGE_AVATAR_MAX_SIZE, env.IMAGE_AVATAR_MAX_SIZE, {
                    fit: 'inside',
                    withoutEnlargement: true,
                })
                .webp({ quality: env.IMAGE_AVATAR_QUALITY })
                .toBuffer({ resolveWithObject: true });

            return {
                checksum,
                detectedFormat,
                originalWidth: metadata.width,
                originalHeight: metadata.height,
                primary: {
                    variant: 'AVATAR',
                    buffer: avatarOut.data,
                    mimeType: 'image/webp',
                    extension: 'webp',
                    width: avatarOut.info.width,
                    height: avatarOut.info.height,
                },
                secondaryVariants: [],
            };
        }

        // PRODUCT or CATEGORY: Detail (max 1600x1600) + Thumbnail (max 400x400)
        const [detailOut, thumbOut] = await Promise.all([
            sharp(rawBuffer, { limitInputPixels: env.IMAGE_MAX_PIXELS })
                .rotate()
                .resize(env.IMAGE_DETAIL_MAX_SIZE, env.IMAGE_DETAIL_MAX_SIZE, {
                    fit: 'inside',
                    withoutEnlargement: true,
                })
                .webp({ quality: env.IMAGE_DETAIL_QUALITY })
                .toBuffer({ resolveWithObject: true }),
            sharp(rawBuffer, { limitInputPixels: env.IMAGE_MAX_PIXELS })
                .rotate()
                .resize(env.IMAGE_THUMB_MAX_SIZE, env.IMAGE_THUMB_MAX_SIZE, {
                    fit: 'inside',
                    withoutEnlargement: true,
                })
                .webp({ quality: env.IMAGE_THUMB_QUALITY })
                .toBuffer({ resolveWithObject: true }),
        ]);

        const secondaryVariants: ProcessedVariantBuffer[] = [
            {
                variant: 'THUMBNAIL',
                buffer: thumbOut.data,
                mimeType: 'image/webp',
                extension: 'webp',
                width: thumbOut.info.width,
                height: thumbOut.info.height,
            },
        ];

        if (env.IMAGE_KEEP_ORIGINAL) {
            const origMimeMap: Record<DetectedImageFormat, string> = {
                jpeg: 'image/jpeg',
                png: 'image/png',
                webp: 'image/webp',
                gif: 'image/gif',
                avif: 'image/avif',
            };
            secondaryVariants.push({
                variant: 'ORIGINAL',
                buffer: rawBuffer,
                mimeType: origMimeMap[detectedFormat],
                extension: detectedFormat === 'jpeg' ? 'jpg' : detectedFormat,
                width: metadata.width,
                height: metadata.height,
            });
        }

        return {
            checksum,
            detectedFormat,
            originalWidth: metadata.width,
            originalHeight: metadata.height,
            primary: {
                variant: 'DETAIL',
                buffer: detailOut.data,
                mimeType: 'image/webp',
                extension: 'webp',
                width: detailOut.info.width,
                height: detailOut.info.height,
            },
            secondaryVariants,
        };
    }
}
