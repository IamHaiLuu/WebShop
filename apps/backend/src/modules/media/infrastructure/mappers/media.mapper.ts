import { Media } from '@prisma/client';
import { MediaDto } from '@webshop/contracts';

export function toMediaDto(media: Media): MediaDto {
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
