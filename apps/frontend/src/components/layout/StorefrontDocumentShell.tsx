import React, { Suspense } from 'react';
import { AppQueryProvider } from '../../lib/query-provider';
import { SweetToastOverlay } from '../shared/SweetToastOverlay';
import { StorefrontHeader } from './StorefrontHeader';
import { StorefrontFooter } from './StorefrontFooter';

export function StorefrontDocumentShell({
    children,
    includeChrome = true,
}: {
    children: React.ReactNode;
    includeChrome?: boolean;
}) {
    return (
        <html lang="vi">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                <link rel="shortcut icon" href="/assets/img/favicon.ico" type="image/x-icon" />
                <link rel="stylesheet" href="/assets/css/style.css" />
                <link rel="stylesheet" href="/assets/css/favorite.css" />
            </head>
            <body className="preloader-deactive">
                <AppQueryProvider>
                    {includeChrome ? (
                        <>
                            <div className="wrapper">
                                <main className="main-content">
                                    <Suspense fallback={<div style={{ height: 100 }} />}>
                                        <StorefrontHeader />
                                    </Suspense>
                                    {children}
                                </main>
                            </div>
                            <StorefrontFooter />
                        </>
                    ) : (
                        children
                    )}
                    <SweetToastOverlay />
                </AppQueryProvider>
            </body>
        </html>
    );
}
