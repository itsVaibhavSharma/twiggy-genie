import type { Metadata, Viewport } from 'next';
import { Anek_Devanagari, Anek_Latin, Spline_Sans_Mono } from 'next/font/google';
import './globals.css';

const anek = Anek_Latin({ subsets: ['latin', 'latin-ext'], axes: ['wdth'], variable: '--font-anek' });
const devanagari = Anek_Devanagari({
  subsets: ['devanagari'],
  axes: ['wdth'],
  variable: '--font-anek-devanagari',
  preload: false,
});
const mono = Spline_Sans_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: { default: 'Twiggy Genie', template: '%s | Twiggy' },
  description: 'Order food by asking for it, in Twiggy or in any AI assistant that speaks MCP.',
};

export const viewport: Viewport = {
  themeColor: '#0d4a2d',
  // The composer must stay above the on-screen keyboard.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${anek.variable} ${devanagari.variable} ${mono.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
