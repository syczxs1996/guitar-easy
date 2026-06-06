import { OPEN_CHORDS, SUBSTITUTIONS } from '../music/chords'

/**
 * 把任意和弦替换成 ≤3 品库中的和弦。
 * 优先级：直接命中 > 替代表 > 原样返回（标记为难）
 */
export function substituteChord(chord: string): { chord: string; replaced: boolean; supported: boolean } {
  if (chord in OPEN_CHORDS) {
    return { chord, replaced: false, supported: true }
  }
  if (chord in SUBSTITUTIONS) {
    const sub = SUBSTITUTIONS[chord]
    return { chord: sub, replaced: true, supported: sub in OPEN_CHORDS }
  }
  return { chord, replaced: false, supported: false }
}
