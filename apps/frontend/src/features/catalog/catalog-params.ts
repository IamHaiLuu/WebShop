export function normalizeHomeCatalogParams(params: {
    page0?: number;
    size?: number;
    cid?: string;
}) {
    const safePage0 =
        typeof params.page0 === 'number' && Number.isFinite(params.page0) && params.page0 >= 0
            ? Math.floor(params.page0)
            : 0;
    const safeSize =
        typeof params.size === 'number' && Number.isFinite(params.size) && params.size > 0
            ? Math.min(Math.floor(params.size), 50)
            : 10;
    const normalizedCid = params.cid?.trim() || undefined;
    return { safePage0, safeSize, normalizedCid };
}
