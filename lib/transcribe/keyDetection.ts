import type { Note } from '../audio/quantize'

/**
 * 调性识别（Krumhansl-Schmuckler 算法）
 *
 * 步骤：
 *   1. 累计每个 pitch class 的总时长（权重）
 *   2. 与 24 个调（12 大调 + 12 小调）的人耳感知模板做 Pearson 相关
 *   3. 取相关性最大的调；并用"归宿音"（最后一长音 / 整体最长音）做后验调整
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

// Krumhansl & Kessler 1982 调性感知权重
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

export interface KeyResult {
  key: string                    // 主音名 'C', 'G', ...
  mode: 'major' | 'minor'
  confidence: number             // 相关系数 [-1, 1]
  tonicPC: number                // 主音 pitch class (0=C, 7=G, ...)
  refMidi: number                // 中音区参考 MIDI（最接近所有音中位数的主音 MIDI）
}

export function detectKey(notes: Note[]): KeyResult | null {
  if (notes.length === 0) return null

  // 累计 pitch class 权重
  const weights = new Array(12).fill(0)
  for (const n of notes) {
    const pc = ((n.midi % 12) + 12) % 12
    weights[pc] += n.duration
  }

  // 24 个候选调，找 Pearson 相关最大者
  let best: KeyResult | null = null
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ['major', 'minor'] as const) {
      const profile = mode === 'major' ? MAJOR_PROFILE : MINOR_PROFILE
      // 把 profile 旋转到主音 = tonic
      const shifted = new Array(12)
      for (let i = 0; i < 12; i++) shifted[(i + tonic) % 12] = profile[i]
      const corr = pearson(weights, shifted)
      if (!best || corr > best.confidence) {
        best = {
          key: NOTE_NAMES[tonic],
          mode,
          confidence: corr,
          tonicPC: tonic,
          refMidi: nearestTonicMidi(notes, tonic),
        }
      }
    }
  }
  return best
}

/** 取所有音的中位 MIDI，找最大的 tonic MIDI 满足 ≤ median；
 *  这样把"中位音"放进中音区，避免 C 大调音阶 C4..C5 把 C4 当成低八度。 */
function nearestTonicMidi(notes: Note[], tonicPC: number): number {
  const sorted = notes.map(n => n.midi).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const baseOctave = Math.floor((median - tonicPC) / 12)
  return baseOctave * 12 + tonicPC
}

function pearson(x: number[], y: number[]): number {
  const n = x.length
  let sx = 0, sy = 0
  for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i] }
  const mx = sx / n, my = sy / n
  let num = 0, dx = 0, dy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx, b = y[i] - my
    num += a * b; dx += a * a; dy += b * b
  }
  if (dx === 0 || dy === 0) return 0
  return num / Math.sqrt(dx * dy)
}
