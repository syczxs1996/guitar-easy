import type { PitchSample } from '../audio/pitchDetection'
import { quantizeToNotes, type Note } from '../audio/quantize'
import { detectKey, type KeyResult } from './keyDetection'
import { notesToSolfege, type SolfegeNote } from './solfege'
import { suggestChords, type ChordSuggestionResult } from './chordSuggestion'

export interface TranscriptionPipelineResult {
  notes: Note[]
  key: KeyResult | null
  solfege: SolfegeNote[]
  chords: ChordSuggestionResult | null
  explanation: string[]
}

export function transcribeSamples(samples: PitchSample[]): TranscriptionPipelineResult {
  const notes = quantizeToNotes(samples, { minDuration: 0.1, smoothingWindow: 5 })
  const key = detectKey(notes)
  const solfege = key ? notesToSolfege(notes, key) : []
  const chords = suggestChords(notes, key)

  const explanation = [
    `识别到 ${notes.length} 个稳定音符`,
    key ? `定调为 ${key.key}${key.mode === 'minor' ? 'm' : ''}` : '未能定调',
    solfege.length > 0 ? `简谱为 ${solfege.map(s => s.token).join(' ')}` : '没有可用简谱',
    chords ? `匹配和弦模板：${chords.matchedTemplate}` : '没有生成和弦候选',
    '谱面草稿仅使用本次听到的音高生成',
  ]

  return { notes, key, solfege, chords, explanation }
}
