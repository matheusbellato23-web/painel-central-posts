import { NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs/promises'

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
}

export async function GET(
  _request: Request,
  { params }: { params: { filename: string } }
) {
  const safeName = path.basename(params.filename || '')
  if (!safeName || safeName.includes('..')) {
    return new NextResponse('Invalid filename', { status: 400 })
  }

  const filePath = path.join(process.cwd(), 'public', 'uploads', safeName)
  try {
    const buffer = await fs.readFile(filePath)
    const ext = path.extname(safeName).toLowerCase()
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream'

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch {
    return new NextResponse('Not found', { status: 404 })
  }
}
