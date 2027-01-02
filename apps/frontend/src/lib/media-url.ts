import type React from 'react';
import { withBasePath } from './base-path';

export const PRODUCT_FALLBACK_IMAGE_SRC = withBasePath('/assets/img/logo.png');
export const AVATAR_FALLBACK_IMAGE_SRC = withBasePath('/assetss/img/avatar.jpg');

const MEDIA_UUID_PATH_RE = /^((?:\/[a-zA-Z0-9_-]+)?\/api\/v1\/media\/[0-9a-fA-F-]{36})(?:\?(.*))?$/;

function sanitizeImageCandidate(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
        return null;
    }
    if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) {
        return trimmed;
    }
    if (/^assets?\/img\//i.test(trimmed)) {
        return `/${trimmed}`;
    }
    return null;
}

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

export function resolvePublicAssetUrl(
    raw: string | null | undefined,
    fallback = '/assets/img/logo.png',
): string {
    const clean = sanitizeImageCandidate(raw);
    return withBasePath(clean || fallback);
}

export function resolveBackendThumbnailUrl(source: {
    thumbnailUrl?: string | null;
    imageUrl?: string | null;
    primaryMediaId?: string | null;
}): string {
    if (source.primaryMediaId) {
        return withBasePath(`/api/v1/media/${source.primaryMediaId}?variant=thumbnail`);
    }
    const cleanThumb = sanitizeImageCandidate(source.thumbnailUrl);
    if (cleanThumb) {
        return withBasePath(ensureVariantParam(cleanThumb, 'thumbnail'));
    }
    const cleanImg = sanitizeImageCandidate(source.imageUrl);
    if (cleanImg) {
        return withBasePath(ensureVariantParam(cleanImg, 'thumbnail'));
    }
    return PRODUCT_FALLBACK_IMAGE_SRC;
}

export function resolveBackendDetailUrl(source: {
    imageUrl?: string | null;
    thumbnailUrl?: string | null;
    primaryMediaId?: string | null;
}): string {
    if (source.primaryMediaId) {
        return withBasePath(`/api/v1/media/${source.primaryMediaId}?variant=detail`);
    }
    const cleanImg = sanitizeImageCandidate(source.imageUrl);
    if (cleanImg) {
        return withBasePath(ensureVariantParam(cleanImg, 'detail'));
    }
    const cleanThumb = sanitizeImageCandidate(source.thumbnailUrl);
    if (cleanThumb) {
        return withBasePath(ensureVariantParam(cleanThumb, 'detail'));
    }
    return PRODUCT_FALLBACK_IMAGE_SRC;
}

export function handleProductImageError(e: React.SyntheticEvent<HTMLImageElement>): void {
    const img = e.currentTarget;
    if (img.dataset.fallbackApplied === 'true') {
        return;
    }
    img.dataset.fallbackApplied = 'true';
    img.src = PRODUCT_FALLBACK_IMAGE_SRC;
}
