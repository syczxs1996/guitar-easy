import { readFile } from 'fs/promises'
import { join, resolve } from 'path'
import { NextRequest, NextResponse } from 'next/server'

const AUDIO_FIXTURE_DIR = resolve(process.cwd(), 'tests', 'fixtures', 'audio')
const MIME_BY_EXT: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { file: string } }
) {
  const file = decodeURIComponent(params.file)
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
  const contentType = MIME_BY_EXT[ext]

  if (!contentType || file.includes('/') || file.includes('\\')) {
    return new NextResponse('Unsupported fixture', { status: 404 })
  }

  const target = resolve(join(AUDIO_FIXTURE_DIR, file))
  if (!target.startsWith(AUDIO_FIXTURE_DIR)) {
    return new NextResponse('Invalid fixture path', { status: 400 })
  }

  try {
    const bytes = await readFile(target)
    return new NextResponse(bytes, {
      headers: {
        'content-type': contentType,
        'cache-control': 'no-store',
      },
    })
  } catch {
    return new NextResponse('Fixture not found', { status: 404 })
  }
}
