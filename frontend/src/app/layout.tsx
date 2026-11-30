import type { Metadata } from 'next';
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

export const metadata: Metadata = {
  title: 'DocxCheck — Evidence-First Document Intelligence Workspace',
  description:
    'Ask Doc with grounded page citations, source provenance tracing, AI writing signal review, and forensic document comparison.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`h-full antialiased ${manrope.variable} ${inter.variable}`}>
      <body className="min-h-full flex flex-col bg-canvas text-text-main font-sans selection:bg-primary-soft selection:text-primary">
        {children}
      </body>
    </html>
  );
}
