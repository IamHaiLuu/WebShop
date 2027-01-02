import React, { Suspense } from 'react';
import { withBasePath } from '../../lib/base-path';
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
                <link
                    rel="shortcut icon"
                    href={withBasePath('/assets/img/favicon.ico')}
                    type="image/x-icon"
                />
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
                <link
                    rel="stylesheet"
                    href="https://fonts.googleapis.com/css?family=Poppins:300,400,400i,500,500i,600,700,800,900&display=swap"
                />
                <link rel="stylesheet" href={withBasePath('/assets/css/headroom.css')} />
                <link rel="stylesheet" href={withBasePath('/assets/css/slicknav.min.css')} />
                <link rel="stylesheet" href={withBasePath('/assets/css/bootstrap.min.css')} />
                <link
                    rel="stylesheet"
                    href="https://cdn.jsdelivr.net/npm/swiper@5.4.5/css/swiper.min.css"
                />
                <link
                    rel="stylesheet"
                    href="https://cdn.jsdelivr.net/npm/font-awesome@4.7.0/css/font-awesome.min.css"
                />
                <link
                    rel="stylesheet"
                    href="https://cdn.jsdelivr.net/npm/material-design-iconic-font@2.2.0/dist/css/material-design-iconic-font.min.css"
                />
                <link rel="stylesheet" href={withBasePath('/assets/css/style.css?v=20261227b')} />
                <link
                    rel="stylesheet"
                    href={withBasePath('/assets/css/favorite.css?v=20261227b')}
                />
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
