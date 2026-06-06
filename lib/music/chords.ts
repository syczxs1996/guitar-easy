/**
 * 开放和弦库（全部 ≤ 3 品，新手友好）
 * frets: [string6(low E), string5, string4, string3, string2, string1(high E)]
 *   -1 表示该弦不弹（mute）
 */

export interface ChordShape {
  name: string
  frets: [number, number, number, number, number, number]
  difficulty: 1 | 2 | 3
}

export const OPEN_CHORDS: Record<string, ChordShape> = {
  // 一星：纯开放，无横按
  C:      { name: 'C',      frets: [-1, 3, 2, 0, 1, 0], difficulty: 1 },
  G:      { name: 'G',      frets: [3, 2, 0, 0, 0, 3],  difficulty: 1 },
  D:      { name: 'D',      frets: [-1, -1, 0, 2, 3, 2], difficulty: 1 },
  A:      { name: 'A',      frets: [-1, 0, 2, 2, 2, 0], difficulty: 1 },
  E:      { name: 'E',      frets: [0, 2, 2, 1, 0, 0],  difficulty: 1 },
  Em:     { name: 'Em',     frets: [0, 2, 2, 0, 0, 0],  difficulty: 1 },
  Am:     { name: 'Am',     frets: [-1, 0, 2, 2, 1, 0], difficulty: 1 },
  Dm:     { name: 'Dm',     frets: [-1, -1, 0, 2, 3, 1], difficulty: 1 },
  Em7:    { name: 'Em7',    frets: [0, 2, 0, 0, 0, 0],  difficulty: 1 },
  Am7:    { name: 'Am7',    frets: [-1, 0, 2, 0, 1, 0], difficulty: 1 },
  Dsus2:  { name: 'Dsus2',  frets: [-1, -1, 0, 2, 3, 0], difficulty: 1 },
  Dsus4:  { name: 'Dsus4',  frets: [-1, -1, 0, 2, 3, 3], difficulty: 1 },

  // 二星：含转位或简单变化
  'G/B':  { name: 'G/B',    frets: [-1, 2, 0, 0, 0, 3], difficulty: 2 },
  'D/F#': { name: 'D/F#',   frets: [2, -1, 0, 2, 3, 2], difficulty: 2 },
  Cadd9:  { name: 'Cadd9',  frets: [-1, 3, 2, 0, 3, 0], difficulty: 2 },
  Cmaj7:  { name: 'Cmaj7',  frets: [-1, 3, 2, 0, 0, 0], difficulty: 1 },
  Fmaj7:  { name: 'Fmaj7',  frets: [-1, -1, 3, 2, 1, 0], difficulty: 2 },
  Dm7:    { name: 'Dm7',    frets: [-1, -1, 0, 2, 1, 1], difficulty: 2 },
  G7:     { name: 'G7',     frets: [3, 2, 0, 0, 0, 1],  difficulty: 1 },
  Asus2:  { name: 'Asus2',  frets: [-1, 0, 2, 2, 0, 0], difficulty: 1 },
}

/**
 * 难和弦 → 易和弦的功能等价替代表
 * 原则：保持调内功能不变，共享尽量多的音
 */
export const SUBSTITUTIONS: Record<string, string> = {
  // 横按和弦 → 替代
  F: 'Fmaj7',
  Bm: 'D',          // iii ↔ I (共享 D-F#)
  Bm7: 'D',
  'F#m': 'A',       // 同上
  'F#m7': 'A',
  'C#m': 'E',
  B: 'D/F#',
  B7: 'D',
  Bb: 'F',          // 实在没办法：简化为 F → Fmaj7
  Eb: 'C',

  // 转位和弦 → 退化为基础三和弦
  'C/E': 'C',
  'C/G': 'C',
  'Am/G': 'Am',
  'Am/F#': 'Am',
  'Am/E': 'Am',
  'F/C': 'Fmaj7',
  'F/A': 'Fmaj7',
  'D/A': 'D',
  'Em/B': 'Em',
  'Em/D': 'Em',
  'G/D': 'G',
  'G/F#': 'G',
}

/** 该和弦是否在我们的 ≤3 品库中 */
export function isOpenChord(chord: string): boolean {
  return chord in OPEN_CHORDS
}
