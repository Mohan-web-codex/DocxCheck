import type { Metadata, Viewport } from 'next';
import {
  Newsreader,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
  Noto_Sans_Tamil,
  Noto_Sans_Devanagari,
  Noto_Sans_Telugu,
  Noto_Sans_Malayalam,
  Noto_Sans_Kannada,
} from 'next/font/google';
import './globals.css';

const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  adjustFontFallback: false,
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

const notoSansTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  variable: '--font-tamil',
  display: 'swap',
  preload: false,
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-devanagari',
  display: 'swap',
  preload: false,
});

const notoSansTelugu = Noto_Sans_Telugu({
  subsets: ['telugu'],
  variable: '--font-telugu',
  display: 'swap',
  preload: false,
});

const notoSansMalayalam = Noto_Sans_Malayalam({
  subsets: ['malayalam'],
  variable: '--font-malayalam',
  display: 'swap',
  preload: false,
});

const notoSansKannada = Noto_Sans_Kannada({
  subsets: ['kannada'],
  variable: '--font-kannada',
  display: 'swap',
  preload: false,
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
    <html
      lang="en"
      className={`h-full antialiased ${plusJakartaSans.variable} ${newsreader.variable} ${jetbrainsMono.variable} ${notoSansTamil.variable} ${notoSansDevanagari.variable} ${notoSansTelugu.variable} ${notoSansMalayalam.variable} ${notoSansKannada.variable}`}
    >
      <body className="min-h-full flex flex-col bg-[#FBF9F5] text-[#141413] font-sans selection:bg-[#FCEEED] selection:text-[#141413]">
        {children}
      </body>
    </html>
  );
}
