import type { Note } from '../audio/quantize'
import type { KeyResult } from './keyDetection'
import { notesToSolfege } from './solfege'
import { transposeChord } from '../music/notes'

export interface ChordBar {
  chord: string
  reason: string
}

export interface ChordSuggestionResult {
  progression: ChordBar[]
  matchedTemplate: string
}

/**
 * MVP chord suggestion.
 *
 * This mirrors how a guitarist starts: identify the key, then try common pop
 * progressions before exotic chords.
 */
export function suggestChords(notes: Note[], key: KeyResult | null): ChordSuggestionResult | null {
  if (!key || notes.length === 0) return null

  const solfege = notesToSolfege(notes, key).map(n => n.token)
  const compact = solfege.join(' ')

  if (key.mode === 'major') {
    const progression = ['C', 'Am', 'F', 'G'].map(chord =>
      transposeChord(chord, key.tonicPC)
    )
    return {
      matchedTemplate: `${key.key} 大调通用流行进行，旋律：${compact}`,
      progression: progression.map(chord => ({
        chord,
        reason: `${key.key} 大调高频 1-6-4-5 进行，适合作为主歌/副歌初稿`,
      })),
    }
  }

  const relativeMajorPC = (key.tonicPC + 3) % 12
  const minorProgression = ['Am', 'F', 'C', 'G'].map(chord =>
    transposeChord(chord, relativeMajorPC)
  )
  return {
    matchedTemplate: `${key.key}m 小调通用流行进行`,
    progression: minorProgression.map(chord => ({
      chord,
      reason: `${key.key} 小调高频 1-b6-b3-b7 走向，适合作为伴奏初稿`,
    })),
  }
}
