import React from 'react';
import type { Metadata } from 'next';
import { StorefrontDocumentShell } from '../../components/layout/StorefrontDocumentShell';

export const metadata: Metadata = {
    title: 'Account - Julie WebShop',
};

export default function AuthRootLayout({ children }: { children: React.ReactNode }) {
    return <StorefrontDocumentShell>{children}</StorefrontDocumentShell>;
}
