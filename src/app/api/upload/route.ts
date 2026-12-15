import { NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs/promises'
import crypto from 'crypto'
import { getCurrentAdmin } from '@/lib/auth'
import { apiUrl } from '@/lib/base-path'

const IMAGE_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

const VIDEO_MIME: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
}

function matchesImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false
  if (ext === '.jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  if (ext === '.png')
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  if (ext === '.gif') return buf.subarray(0, 4).toString('ascii') === 'GIF8'
  if (ext === '.webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  return false
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!file || !(file instanceof File) || file.size <= 0) {
      return NextResponse.json({ error: 'Nenhum arquivo válido enviado.' }, { status: 400 })
    }

    const imageExt = IMAGE_MIME[file.type]
    const videoExt = VIDEO_MIME[file.type]

    if (!imageExt && !videoExt) {
      return NextResponse.json(
        { error: 'Formato não suportado. Use JPG, PNG, WebP, GIF, MP4, WebM ou MOV.' },
        { status: 400 }
      )
    }

    const isVideo = Boolean(videoExt)
    const maxBytes = isVideo ? 50 * 1024 * 1024 : 12 * 1024 * 1024
    if (file.size > maxBytes) {
      return NextResponse.json(
        {
          error: isVideo
            ? 'Vídeo excede o limite de 50 MB.'
            : 'Imagem excede o limite de 12 MB.',
        },
        { status: 400 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    if (!isVideo && imageExt && !matchesImageMagicBytes(buffer, imageExt)) {
      return NextResponse.json(
        { error: 'Conteúdo não corresponde a uma imagem válida.' },
        { status: 400 }
      )
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    await fs.mkdir(uploadsDir, { recursive: true })

    const ext = imageExt || videoExt || '.jpg'
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`
    await fs.writeFile(path.join(uploadsDir, filename), buffer)

    return NextResponse.json({
      ok: true,
      kind: isVideo ? 'video' : 'image',
      url: apiUrl(`/api/uploads/${filename}`),
    })
  } catch (err) {
    console.error('Upload error:', err)
    return NextResponse.json({ error: 'Erro ao salvar arquivo.' }, { status: 500 })
  }
}
