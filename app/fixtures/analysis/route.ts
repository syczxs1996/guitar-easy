import { mkdir, writeFile } from 'fs/promises'
import { dirname, resolve } from 'path'
import { NextRequest, NextResponse } from 'next/server'

const OUTPUT_PATH = resolve(process.cwd(), '.tmp', 'fixture-analysis.json')

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json()
    await mkdir(dirname(OUTPUT_PATH), { recursive: true })
    await writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2), 'utf8')
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    )
  }
}
