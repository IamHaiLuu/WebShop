import React from 'react';
import type { Metadata } from 'next';
import { StorefrontDocumentShell } from '../../components/layout/StorefrontDocumentShell';

export const metadata: Metadata = {
    title: 'Homepage - Julie WebShop',
    description: 'Julie E-commerce Storefront',
};

export default function StorefrontRootLayout({ children }: { children: React.ReactNode }) {
    return <StorefrontDocumentShell>{children}</StorefrontDocumentShell>;
}
