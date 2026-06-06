import { transposeChord } from '../music/notes'
import { OPEN_CHORDS, SUBSTITUTIONS } from '../music/chords'
import { substituteChord } from './substituteChord'

/**
 * 评分：把一组形状和弦评分。
 *  - 一星开放和弦：+5
 *  - 二星开放和弦：+3
 *  - 通过替代表可达开放：+2
 *  - 完全无法处理：-5
 */
export function scoreShapes(shapes: string[]): number {
  let s = 0
  for (const c of shapes) {
    const direct = OPEN_CHORDS[c]
    if (direct) {
      s += direct.difficulty === 1 ? 5 : 3
      continue
    }
    if (c in SUBSTITUTIONS) {
      const sub = SUBSTITUTIONS[c]
      if (sub in OPEN_CHORDS) {
        s += 2
        continue
      }
    }
    s -= 5
  }
  return s
}

/**
 * 在 capo 0~7 中暴力搜索，找出让"形状"最易弹的方案。
 * 含义：用户夹 capo 在 N 品后，实际按出的形状 = 原和弦下移 N 个半音。
 * 音响保持与原曲相同。
 */
export function pickBestKey(originalChords: string[]): {
  capo: number
  shapes: string[]
  score: number
} {
  let best = { capo: 0, shapes: originalChords, score: -Infinity }
  for (let capo = 0; capo <= 7; capo++) {
    const shapes = originalChords.map(c => transposeChord(c, -capo))
    // 用替代后的形状评分（更贴近真实可弹性）
    const afterSub = shapes.map(c => substituteChord(c).chord)
    const s = scoreShapes(afterSub)
    if (s > best.score) {
      best = { capo, shapes, score: s }
    }
  }
  return best
}
