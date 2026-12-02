import type { Metadata, Viewport } from 'next';
import { Manrope, Inter } from 'next/font/google';
import '../styles/globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FAF9F5',
};

export const metadata: Metadata = {
  title: {
    default: 'DocxCheck — Evidence-First Document Intelligence Workspace',
    template: '%s | DocxCheck',
  },
  description:
    'Ask Doc with grounded page citations, hybrid M:N document comparison, multilingual Auto-OCR & translation, TipTap diff revisions, Excel anomaly audits, and 7-format evidence reports.',
  keywords: [
    'document intelligence',
    'RAG',
    'document comparison',
    'OCR',
    'translation',
    'excel intelligence',
    'pgvector',
    'Supabase',
  ],
  openGraph: {
    type: 'website',
    title: 'DocxCheck — Evidence-First Document Intelligence Workspace',
    description:
      'Analyze, compare, translate, audit, and compile cited forensic evidence reports in an isolated Warm Ivory workspace.',
    siteName: 'DocxCheck',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'DocxCheck — Document Intelligence Workspace',
    description:
      'Cited RAG, hybrid document similarity, multilingual Auto-OCR, Excel anomaly detection, and deterministic exports.',
  },
  icons: {
    icon: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`h-full antialiased ${manrope.variable} ${inter.variable}`}>
      <body className="min-h-full flex flex-col bg-[#FAF9F5] text-[#1B1B1B] font-sans selection:bg-[#FFE5DB] selection:text-[#1B1B1B]">
        {children}
      </body>
    </html>
  );
}
