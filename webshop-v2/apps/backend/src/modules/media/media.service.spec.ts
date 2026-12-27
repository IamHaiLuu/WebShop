import { BadRequestException, ConflictException } from '@nestjs/common';
import sharp from 'sharp';
import { ImageProcessingService } from './image-processing.service';
import { MediaService } from './media.module';
import { RoleCode } from '@webshop/contracts';

describe('ImageProcessingService & MediaService (Unit)', () => {
  const processor = new ImageProcessingService();

  it('rejects non-image payloads spoofing image MIME type via magic byte check', async () => {
    const fakeBuffer = Buffer.from('<?php echo "malicious"; ?>', 'utf8');
    await expect(processor.validateAndProcess(fakeBuffer, 'PRODUCT')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('converts large PNG to WebP detail (<=1600px) and thumbnail (<=400px) without upscaling small images', async () => {
    const largePng = await sharp({
      create: {
        width: 2000,
        height: 1000,
        channels: 3,
        background: { r: 247, g: 107, b: 106 },
      },
    })
      .png()
      .toBuffer();

    const bundle = await processor.validateAndProcess(largePng, 'PRODUCT');
    expect(bundle.detectedFormat).toBe('png');
    expect(bundle.primary.mimeType).toBe('image/webp');
    expect(bundle.primary.width).toBe(1600);
    expect(bundle.primary.height).toBe(800);
    expect(bundle.secondaryVariants).toHaveLength(1);
    expect(bundle.secondaryVariants[0].variant).toBe('THUMBNAIL');
    expect(bundle.secondaryVariants[0].width).toBe(400);
    expect(bundle.secondaryVariants[0].height).toBe(200);

    // Small image 200x150 must NOT be upscaled
    const smallJpeg = await sharp({
      create: {
        width: 200,
        height: 150,
        channels: 3,
        background: { r: 96, g: 93, b: 175 },
      },
    })
      .jpeg()
      .toBuffer();

    const smallBundle = await processor.validateAndProcess(smallJpeg, 'PRODUCT');
    expect(smallBundle.primary.width).toBe(200);
    expect(smallBundle.primary.height).toBe(150);
    expect(smallBundle.secondaryVariants[0].width).toBe(200);
  });

  it('rolls back uploaded S3 objects when database transaction fails & blocks deleting referenced media', async () => {
    const storageMock = {
      exists: jest.fn().mockResolvedValue(false),
      upload: jest.fn().mockResolvedValue({ bucket: 'product-images', key: 'k' }),
      delete: jest.fn().mockResolvedValue(undefined),
      download: jest.fn(),
      getMetadata: jest.fn(),
      getPresignedUrl: jest.fn(),
      isHealthy: jest.fn().mockResolvedValue(true),
    };

    const prismaMock = {
      media: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({
          id: 'media-1',
          bucket: 'product-images',
          objectKey: 'products/test.webp',
          childVariants: [],
        }),
        delete: jest.fn(),
      },
      product: { count: jest.fn().mockResolvedValue(1) },
      productImage: { count: jest.fn().mockResolvedValue(0) },
      category: { count: jest.fn().mockResolvedValue(0) },
      user: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn().mockRejectedValue(new Error('Simulated DB Failure')),
    };

    const mediaService = new MediaService(
      prismaMock as never,
      storageMock,
      processor,
      { record: jest.fn() } as never,
    );

    const validPng = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    const adminActor = {
      sessionId: 's1',
      userId: 1,
      username: 'admin',
      email: 'admin@webshop.local',
      fullname: 'Admin',
      roles: [RoleCode.ADMIN],
      csrfToken: 'c1',
    };

    await expect(
      mediaService.uploadImage(
        { buffer: validPng, originalname: 'watch.png' } as Express.Multer.File,
        'PRODUCT',
        adminActor,
      ),
    ).rejects.toThrow();

    // Both detail and thumbnail S3 uploads must be rolled back via storage.delete!
    expect(storageMock.upload).toHaveBeenCalledTimes(2);
    expect(storageMock.delete).toHaveBeenCalledTimes(2);

    // Referenced media cannot be deleted
    await expect(mediaService.deleteMediaSafely('media-1', adminActor)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
