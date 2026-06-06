export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
export type Note = typeof NOTES[number]

const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#',
}

export function normalizeRoot(root: string): string {
  return FLAT_TO_SHARP[root] ?? root
}

export function noteIndex(note: string): number {
  return NOTES.indexOf(normalizeRoot(note) as Note)
}

export function transposeRoot(root: string, semitones: number): string {
  const idx = noteIndex(root)
  if (idx < 0) return root
  return NOTES[(idx + semitones + 1200) % 12]
}

/** 解析和弦：返回 [根音, 后缀, 低音(可选)]。例： "G/B" -> ["G","","B"]; "Am7" -> ["A","m7",null] */
export function parseChord(chord: string): { root: string; quality: string; bass: string | null } {
  const m = chord.match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/)
  if (!m) return { root: chord, quality: '', bass: null }
  return { root: m[1], quality: m[2] ?? '', bass: m[3] ?? null }
}

/** 整体移调：根音和低音都按 semitones 平移 */
export function transposeChord(chord: string, semitones: number): string {
  const { root, quality, bass } = parseChord(chord)
  const newRoot = transposeRoot(root, semitones)
  const newBass = bass ? transposeRoot(bass, semitones) : null
  return newBass ? `${newRoot}${quality}/${newBass}` : `${newRoot}${quality}`
}
