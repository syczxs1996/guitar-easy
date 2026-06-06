import type { Song, SimplifiedSong } from '../types'
import { pickBestKey } from './pickKey'
import { substituteChord } from './substituteChord'
import { OPEN_CHORDS } from '../music/chords'

/**
 * 主流程：
 *  1. 收集所有 phrase 的和弦
 *  2. 在 capo 0~7 中找最优形状
 *  3. 对每个形状过一次替代表
 *  4. 写回，评估难度
 */
export function simplify(song: Song): SimplifiedSong {
  // 收集全部和弦（保持顺序）
  const flatChords: { secIdx: number; lineIdx: number; phraseIdx: number; chord: string }[] = []
  song.sections.forEach((section, secIdx) => {
    section.lines.forEach((line, lineIdx) => {
      line.forEach((phrase, phraseIdx) => {
        flatChords.push({ secIdx, lineIdx, phraseIdx, chord: phrase.chord })
      })
    })
  })

  // Step 1: 选最佳 capo
  const { capo, shapes } = pickBestKey(flatChords.map(x => x.chord))

  // Step 2: 替代
  const finalShapes = shapes.map(c => substituteChord(c).chord)

  // Step 3: 写回 sections（深拷贝，保留 style/melody/lyrics 等所有字段）
  const sections = song.sections.map(s => ({
    ...s,
    lines: s.lines.map(line => line.map(p => ({ ...p }))),
  }))
  flatChords.forEach((meta, i) => {
    const phrase = sections[meta.secIdx].lines[meta.lineIdx][meta.phraseIdx]
    phrase.chord = finalShapes[i]
    phrase.tab = syncStrumFrets(phrase.tab, finalShapes[i])
  })

  // Step 4: 难度评级
  const unique = Array.from(new Set(finalShapes))
  const maxDiffNum = unique.reduce<number>((acc, c) => {
    const d = OPEN_CHORDS[c]?.difficulty ?? 3
    return Math.max(acc, d)
  }, 1)
  const difficulty = (maxDiffNum >= 3 ? 3 : maxDiffNum >= 2 ? 2 : 1) as 1 | 2 | 3

  return { ...song, sections, capo, difficulty }
}

/** 收集 song 中所有不重复的和弦（按出现顺序） */
export function collectUniqueChords(song: Song): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const sec of song.sections) {
    for (const line of sec.lines) {
      for (const p of line) {
        if (!seen.has(p.chord)) {
          seen.add(p.chord)
          out.push(p.chord)
        }
      }
    }
  }
  return out
}

export { substituteChord, pickBestKey }

function syncStrumFrets<T extends Song['sections'][number]['lines'][number][number]['tab']>(
  tab: T,
  chord: string
): T {
  if (!tab) return tab
  const shape = OPEN_CHORDS[chord]
  if (!shape) return tab
  return tab.map(ev => (ev.type === 'strum' ? { ...ev, frets: shape.frets } : ev)) as T
}
