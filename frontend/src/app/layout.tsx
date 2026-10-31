import type { Metadata } from 'next';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'DocXcheck — Zero-Maintenance Document Analysis',
  description:
    'Stateless document intelligence web application with client-side 5-page ceiling enforcement, Firebase Storage, MongoDB Atlas Vector Search, Gemini 1.5 Flash, and Groq.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-canvas text-text-main selection:bg-primary-soft selection:text-primary">
        {children}
      </body>
    </html>
  );
}
