import type { NextConfig } from 'next';

const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();
const normalizedBasePath =
    rawBasePath && rawBasePath !== '/'
        ? `/${rawBasePath.replace(/^\/+/, '').replace(/\/+$/, '')}`
        : '';

const nextConfig: NextConfig = {
    basePath: normalizedBasePath || undefined,
    // Enable standalone output automatically on Linux/Docker (or when explicitly requested);
    // avoids Windows non-elevated symlink EPERM during local host builds.
    output:
        process.env.NEXT_OUTPUT_STANDALONE === 'true' || process.platform !== 'win32'
            ? 'standalone'
            : undefined,
    reactStrictMode: true,
    poweredByHeader: false,
    images: {
        unoptimized: true,
    },
    async redirects() {
        return [
            {
                source: '/cart',
                destination: '/cart/view',
                permanent: false,
            },
            {
                source: '/auth/login',
                destination: '/auth/login/form',
                permanent: false,
            },
            {
                source: '/admin/index.html',
                destination: '/admin',
                permanent: false,
            },
            {
                source: '/shop',
                destination: '/#products',
                permanent: false,
            },
        ];
    },
    async rewrites() {
        const backendOrigin = (
            process.env.BACKEND_INTERNAL_ORIGIN || 'http://127.0.0.1:4000'
        ).replace(/\/+$/, '');
        return [
            {
                source: '/api/v1/:path*',
                destination: `${backendOrigin}/api/v1/:path*`,
            },
            {
                source: '/vnpay/return',
                destination: `${backendOrigin}/api/v1/payments/vnpay/return`,
            },
        ];
    },
};

export default nextConfig;
