const MEDIA_UUID_PATH_RE = /^(\/api\/v1\/media\/[0-9a-fA-F-]{36})(?:\?(.*))?$/;

function ensureVariantParam(url: string, variant: 'thumbnail' | 'detail'): string {
    const match = MEDIA_UUID_PATH_RE.exec(url.trim());
    if (!match) {
        return url;
    }
    const basePath = match[1];
    const params = new URLSearchParams(match[2] ?? '');
    params.set('variant', variant);
    return `${basePath}?${params.toString()}`;
}

export function resolveBackendThumbnailUrl(source: {
    thumbnailUrl?: string | null;
    imageUrl?: string | null;
    primaryMediaId?: string | null;
}): string {
    if (source.primaryMediaId) {
        return `/api/v1/media/${source.primaryMediaId}?variant=thumbnail`;
    }
    if (source.thumbnailUrl && source.thumbnailUrl.trim().length > 0) {
        return ensureVariantParam(source.thumbnailUrl, 'thumbnail');
    }
    if (source.imageUrl && source.imageUrl.trim().length > 0) {
        return ensureVariantParam(source.imageUrl, 'thumbnail');
    }
    return '/assets/img/logo.png';
}

export function resolveBackendDetailUrl(source: {
    imageUrl?: string | null;
    thumbnailUrl?: string | null;
    primaryMediaId?: string | null;
}): string {
    if (source.primaryMediaId) {
        return `/api/v1/media/${source.primaryMediaId}?variant=detail`;
    }
    if (source.imageUrl && source.imageUrl.trim().length > 0) {
        return ensureVariantParam(source.imageUrl, 'detail');
    }
    if (source.thumbnailUrl && source.thumbnailUrl.trim().length > 0) {
        return source.thumbnailUrl;
    }
    return '/assets/img/logo.png';
}
