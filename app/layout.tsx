import type { Metadata } from 'next';
import './tokens.css';
import './globals.css';
import './theme-dark.css';
import './theme.css';
import './design.css';
import './field.css';
import { themeBootScript } from '../lib/theme';
import { cryptoPolyfillScript } from '../lib/crypto-polyfill';

export const metadata: Metadata = {
  title: 'Rotatech · Termelés és tervezés',
  description: 'Dabasi rotációs öntés · heti tervezés és termelési kimutatások',
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hu" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: cryptoPolyfillScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
