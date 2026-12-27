import React from 'react';
import type { Metadata } from 'next';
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
                <link rel="shortcut icon" href="/assetss/img/favicon.ico" />
                <link rel="stylesheet" type="text/css" href="/assetss/css/style.css" />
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
