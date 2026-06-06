import type { PitchSample } from './pitchDetection'

/**
 * 把连续的 pitch 样本序列量化成离散音符。
 *
 * 算法（自下而上）：
 *   1. 每个样本的 midi 取整 → pitch class
 *   2. 滑动窗口取众数（去抖动）
 *   3. 合并连续相同音
 *   4. 过滤过短音（< minDuration）
 */

export interface Note {
  midi: number        // 整数 MIDI 编号
  startTime: number   // 起始时间（秒，相对录音开始）
  duration: number    // 持续时间（秒）
  confidence: number  // 平均 clarity
}

export interface QuantizeOptions {
  minDuration?: number     // 最短音长（秒）；默认 0.08（80ms）
  smoothingWindow?: number // 滑动窗口样本数，做众数；默认 3
  maxGap?: number          // 同音之间允许的最大间隔（秒），超过视为新音；默认 0.06
}

export function quantizeToNotes(samples: PitchSample[], options: QuantizeOptions = {}): Note[] {
  const minDuration = options.minDuration ?? 0.08
  const window = Math.max(1, options.smoothingWindow ?? 3)
  const maxGap = options.maxGap ?? 0.06

  if (samples.length === 0) return []

  // 步骤 1: 取整 MIDI
  const rawMidis = samples.map(s => Math.round(s.midi))

  // 步骤 2: 滑动窗口众数（中心对齐）
  const smoothed: number[] = rawMidis.map((_, i) => {
    const lo = Math.max(0, i - Math.floor(window / 2))
    const hi = Math.min(rawMidis.length, lo + window)
    const counts = new Map<number, number>()
    for (let k = lo; k < hi; k++) {
      counts.set(rawMidis[k], (counts.get(rawMidis[k]) ?? 0) + 1)
    }
    let best = rawMidis[i], bestCount = 0
    counts.forEach((c, m) => { if (c > bestCount) { best = m; bestCount = c } })
    return best
  })

  // 步骤 3: 合并连续相同音
  type Group = { midi: number; samples: { idx: number; time: number; clarity: number }[] }
  const groups: Group[] = []
  for (let i = 0; i < smoothed.length; i++) {
    const m = smoothed[i]
    const s = samples[i]
    const last = groups[groups.length - 1]
    if (last && last.midi === m && s.time - last.samples[last.samples.length - 1].time <= maxGap) {
      last.samples.push({ idx: i, time: s.time, clarity: s.clarity })
    } else {
      groups.push({ midi: m, samples: [{ idx: i, time: s.time, clarity: s.clarity }] })
    }
  }

  // 步骤 4: 输出 Note 并过滤短音
  const notes: Note[] = []
  for (const g of groups) {
    const start = g.samples[0].time
    const end = g.samples[g.samples.length - 1].time
    const duration = end - start
    if (duration < minDuration) continue
    const avgClarity = g.samples.reduce((a, b) => a + b.clarity, 0) / g.samples.length
    notes.push({ midi: g.midi, startTime: start, duration, confidence: avgClarity })
  }
  return notes
}
