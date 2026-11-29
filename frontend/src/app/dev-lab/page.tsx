import React from 'react';
import { notFound } from 'next/navigation';
import BackendLabClient from './BackendLabClient';

export const metadata = {
  title: 'DocxCheck — Backend Engineering Lab (__dev)',
  description: 'Development-only test console for DocxCheck hybrid backend architecture.',
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Server Component Gate:
 * Strictly blocks access in production environment at the server boundary.
 */
export default function BackendLabPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return <BackendLabClient />;
}
