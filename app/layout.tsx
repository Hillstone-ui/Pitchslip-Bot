import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PitchSlip — Daily Football Predictions & AI Match Analyst',
  description:
    'Calm editorial daily Men’s football predictions, odds, form analysis, and result tracking.',
  openGraph: {
    title: 'PitchSlip — Daily Football Predictions & AI Match Analyst',
    description:
      'Calm editorial daily Men’s football predictions, odds, form analysis, and result tracking.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PitchSlip — Daily Football Predictions & AI Match Analyst',
    description:
      'Calm editorial daily Men’s football predictions, odds, form analysis, and result tracking.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body
        className="bg-[#F4F6F5] text-[#111827] font-sans antialiased selection:bg-[#0F6B4B]/15 selection:text-[#111827]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
