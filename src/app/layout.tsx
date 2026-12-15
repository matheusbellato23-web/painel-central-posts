import type { Metadata } from 'next'
import { Archivo, Source_Serif_4 } from 'next/font/google'
import './globals.css'
import PortalShell from '@/components/PortalShell'

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-archivo',
})

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-source-serif',
})

export const metadata: Metadata = {
  title: 'Central de Redação | Publicação Multi-Portal',
  description:
    'Plataforma editorial centralizada para criação de matérias, distribuição simultânea em portais WordPress ou internos e replicação automatizada.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} ${sourceSerif.variable}`}>
      <body className="font-sans">
        <PortalShell>{children}</PortalShell>
      </body>
    </html>
  )
}
