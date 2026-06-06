import type { Note } from '../audio/quantize'
import type { KeyResult } from './keyDetection'

/**
 * MIDI 音符序列 → 简谱 token（含八度标记）
 *
 * 简谱以"主音 = 1"为基准：
 *   半音差 0  → 1
 *   半音差 2  → 2
 *   半音差 4  → 3
 *   半音差 5  → 4
 *   半音差 7  → 5
 *   半音差 9  → 6
 *   半音差 11 → 7
 *   其他半音差 → 升降号 (#1, #2, #4, #5, #6 等)
 *
 * 八度：基于参考主音 MIDI（refMidi），高一个八度加 ' ，低一个八度加 ,
 */

// 大调音阶：半音差 → (degree, accidental)
const MAJOR_SCALE: Record<number, { digit: string; accidental: '' | '#' | 'b' }> = {
  0:  { digit: '1', accidental: '' },
  1:  { digit: '1', accidental: '#' },
  2:  { digit: '2', accidental: '' },
  3:  { digit: '3', accidental: 'b' },
  4:  { digit: '3', accidental: '' },
  5:  { digit: '4', accidental: '' },
  6:  { digit: '4', accidental: '#' },
  7:  { digit: '5', accidental: '' },
  8:  { digit: '5', accidental: '#' },
  9:  { digit: '6', accidental: '' },
  10: { digit: '7', accidental: 'b' },
  11: { digit: '7', accidental: '' },
}

// 小调音阶：半音差 → (degree, accidental)。以 a 小调为例：1=la, 2=si, 3=do...
// 但为简洁起见，我们仍用大调相对（因为 Krumhansl 检测出 minor 时实际相对位置不同）。
// 对于 minor 调，主音在 6 度位置，但用户更习惯把主音读作 1。
// 这里取实用做法：minor 调按 natural minor（1=do, 2=re, 3=mi(b), 4=fa, 5=sol, 6=la(b), 7=si(b)）
const MINOR_SCALE: Record<number, { digit: string; accidental: '' | '#' | 'b' }> = {
  0:  { digit: '1', accidental: '' },
  1:  { digit: '2', accidental: 'b' },
  2:  { digit: '2', accidental: '' },
  3:  { digit: '3', accidental: '' },     // minor 3rd
  4:  { digit: '3', accidental: '#' },
  5:  { digit: '4', accidental: '' },
  6:  { digit: '4', accidental: '#' },
  7:  { digit: '5', accidental: '' },
  8:  { digit: '6', accidental: '' },     // minor 6th
  9:  { digit: '6', accidental: '#' },
  10: { digit: '7', accidental: '' },     // minor 7th
  11: { digit: '7', accidental: '#' },
}

export interface SolfegeNote {
  token: string         // 完整 token，如 "5'"、"#4"、"5,"
  digit: string         // 1-7
  octave: number        // 0=中音区，正=高八度数，负=低八度数
  accidental: '' | '#' | 'b'
  midi: number          // 原始 MIDI
  startTime: number
  duration: number
}

export function notesToSolfege(notes: Note[], key: KeyResult): SolfegeNote[] {
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE
  return notes.map(n => {
    const semitoneFromRef = n.midi - key.refMidi
    // 半音差分解为 octave * 12 + degree (degree 范围 0..11)
    const octave = Math.floor(semitoneFromRef / 12)
    const degree = ((semitoneFromRef % 12) + 12) % 12
    const { digit, accidental } = scale[degree]

    let token = accidental + digit
    if (octave > 0) token += "'".repeat(octave)
    else if (octave < 0) token += ','.repeat(-octave)

    return {
      token,
      digit,
      octave,
      accidental,
      midi: n.midi,
      startTime: n.startTime,
      duration: n.duration,
    }
  })
}
