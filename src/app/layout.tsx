import type { Metadata } from 'next'
import './globals.css'
import PortalShell from '@/components/PortalShell'

export const metadata: Metadata = {
  title: 'Central de Redação | Publicação Multi-Portal',
  description:
    'Plataforma editorial centralizada para criação de matérias, distribuição simultânea em portais WordPress ou internos e replicação automatizada.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=Source+Serif+4:ital,wght@0,400;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans">
        <PortalShell>{children}</PortalShell>
      </body>
    </html>
  )
}
