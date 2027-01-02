import React from 'react';
import type { Metadata } from 'next';
import { withBasePath } from '../../lib/base-path';
import { AppQueryProvider } from '../../lib/query-provider';
import { AdminShell } from '../../components/layout/AdminShell';
import { SweetToastOverlay } from '../../components/shared/SweetToastOverlay';

export const metadata: Metadata = {
    title: 'Julie - Admin Dashboard',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="vi">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                <link rel="shortcut icon" href={withBasePath('/assetss/img/favicon.ico')} />
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link
                    rel="stylesheet"
                    href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500;600;700;800&display=swap"
                />
                <link rel="stylesheet" href={withBasePath('/assetss/css/bootstrap.min.css')} />
                <link
                    rel="stylesheet"
                    href="https://cdn.jsdelivr.net/gh/duyplus/fontawesome-pro@5.15.3/css/all.min.css"
                />
                <link
                    rel="stylesheet"
                    href="https://cdnjs.cloudflare.com/ajax/libs/MaterialDesign-Webfont/2.5.94/css/materialdesignicons.min.css"
                />
                <link
                    rel="stylesheet"
                    href="https://cdnjs.cloudflare.com/ajax/libs/dripicons/2.0.0/webfont.min.css"
                />
                <link
                    rel="stylesheet"
                    type="text/css"
                    href={withBasePath('/assetss/css/style.css')}
                />
            </head>
            <body className="fixed-left">
                <AppQueryProvider>
                    <AdminShell>{children}</AdminShell>
                    <SweetToastOverlay />
                </AppQueryProvider>
            </body>
        </html>
    );
}
