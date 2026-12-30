import type { Metadata, Viewport } from 'next'
import { Shell } from '@/components/Shell'
import { THEME_SCRIPT } from '@/lib/theme'
import '@fontsource-variable/mona-sans/wdth.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Syntropy',
  description: 'Your coach for training, food and running.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f2f3f5',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant that sets the theme before first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  )
}
