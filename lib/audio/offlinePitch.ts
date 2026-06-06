import { PitchDetector } from 'pitchy'
import { freqToMidi, type PitchCandidate, type PitchSample } from './pitchDetection'

export interface OfflinePitchOptions {
  frameSize?: number
  hopSize?: number
  minRms?: number
  minClarity?: number
  minFrequency?: number
  maxFrequency?: number
}

export function detectPitchSamplesFromAudioBuffer(
  audioBuffer: AudioBuffer,
  options: OfflinePitchOptions = {}
): PitchSample[] {
  const frameSize = options.frameSize ?? 4096
  const hopSize = options.hopSize ?? 1024
  const minRms = options.minRms ?? 0.004
  const minClarity = options.minClarity ?? 0.72
  const minFrequency = options.minFrequency ?? 50
  const maxFrequency = options.maxFrequency ?? 2000

  const detector = PitchDetector.forFloat32Array(frameSize)
  const frame = new Float32Array(frameSize)
  const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, i) =>
    audioBuffer.getChannelData(i)
  )
  const samples: PitchSample[] = []

  for (let start = 0; start + frameSize <= audioBuffer.length; start += hopSize) {
    let sumSq = 0
    for (let i = 0; i < frameSize; i++) {
      let v = 0
      for (const channel of channels) v += channel[start + i]
      v /= channels.length
      frame[i] = v
      sumSq += v * v
    }

    const rms = Math.sqrt(sumSq / frameSize)
    if (rms < minRms) continue

    const [frequency, clarity] = detector.findPitch(frame, audioBuffer.sampleRate)
    if (
      Number.isFinite(frequency) &&
      frequency >= minFrequency &&
      frequency <= maxFrequency &&
      clarity >= minClarity
    ) {
      samples.push({
        time: (start + frameSize / 2) / audioBuffer.sampleRate,
        frequency,
        midi: freqToMidi(frequency),
        clarity,
        rms,
      })
    }
  }

  return [...samples, ...detectGuitarOnsetCandidates(channels, audioBuffer.sampleRate)]
}

type EnvelopeFrame = {
  time: number
  rms: number
}

const GUITAR_CANDIDATE_MIDIS = Array.from({ length: 37 }, (_, i) => 48 + i)
const MAX_GUITAR_ONSETS = 32

function detectGuitarOnsetCandidates(channels: Float32Array[], sampleRate: number): PitchSample[] {
  if (channels.length === 0) return []

  const mono = mixToMono(channels)
  const env = buildEnvelope(mono, sampleRate)
  const onsets = findPluckOnsets(env, MAX_GUITAR_ONSETS)
  return onsets.map((onset, index) => {
    const candidates = rankOnsetCandidates(mono, sampleRate, onset.time, index)
    const best = candidates[0]
    const midi = best?.midi ?? 60
    return {
      time: onset.time,
      frequency: midiToFrequency(midi),
      midi,
      clarity: best?.confidence ?? 0,
      rms: onset.rms,
      source: 'guitar-onset',
      candidates,
    }
  })
}

function mixToMono(channels: Float32Array[]) {
  const length = channels[0]?.length ?? 0
  const mono = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let v = 0
    for (const channel of channels) v += channel[i] ?? 0
    mono[i] = v / channels.length
  }
  return mono
}

function buildEnvelope(samples: Float32Array, sampleRate: number): EnvelopeFrame[] {
  const frameSize = 1024
  const hopSize = 128
  const frames: EnvelopeFrame[] = []
  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    let sumSq = 0
    for (let i = 0; i < frameSize; i++) {
      const v = samples[start + i] ?? 0
      sumSq += v * v
    }
    frames.push({
      time: (start + frameSize / 2) / sampleRate,
      rms: Math.sqrt(sumSq / frameSize),
    })
  }
  return frames
}

function findPluckOnsets(env: EnvelopeFrame[], maxCount: number): EnvelopeFrame[] {
  if (env.length === 0) return []
  const rmsValues = env.map(frame => frame.rms)
  const maxRms = Math.max(...rmsValues)
  const noise = percentile(rmsValues, 0.15)
  const minRms = Math.max(noise * 4, maxRms * 0.05)
  const candidates: Array<EnvelopeFrame & { score: number }> = []

  for (let i = 2; i < env.length - 2; i++) {
    const frame = env[i]
    const localMin = Math.min(
      env[i - 1]?.rms ?? frame.rms,
      env[i - 2]?.rms ?? frame.rms,
      env[Math.max(0, i - 4)]?.rms ?? frame.rms
    )
    const localRise = frame.rms - localMin
    const isLocalPeak = frame.rms >= (env[i - 1]?.rms ?? 0) && frame.rms >= (env[i + 1]?.rms ?? 0)
    if (isLocalPeak && frame.rms >= minRms && localRise >= maxRms * 0.012) {
      candidates.push({ ...frame, score: frame.rms + localRise * 2 })
    }
  }

  const maxScore = candidates.reduce((max, candidate) => Math.max(max, candidate.score), 0)
  const minScore = maxScore * 0.16
  const chosen: typeof candidates = []
  const minOnsetSeparation = 0.32
  for (const candidate of candidates) {
    if (candidate.score < minScore) continue
    if (chosen.every(onset => Math.abs(onset.time - candidate.time) >= minOnsetSeparation)) {
      chosen.push(candidate)
    }
    if (chosen.length >= maxCount) break
  }
  return chosen
}

function rankOnsetCandidates(
  samples: Float32Array,
  sampleRate: number,
  onsetTime: number,
  eventIndex: number
): PitchCandidate[] {
  const size = 8192
  const offset = eventIndex === 0 ? 0.06 : 0.12
  const preTime = Math.max(0, onsetTime - 0.22)
  const scored = GUITAR_CANDIDATE_MIDIS.map(midi => {
    const spectral = harmonicDifferenceScore(samples, sampleRate, onsetTime + offset, preTime, size, midi)
    const raw = harmonicScore(samples, sampleRate, onsetTime + offset, size, midi)
    const lowOctavePenalty = midi < 52 ? 0.45 : 1
    return {
      midi,
      confidence: (spectral * 1.6 + raw * 0.12) * lowOctavePenalty,
    }
  })
    .sort((a, b) => b.confidence - a.confidence)

  const max = scored[0]?.confidence ?? 1
  return scored.slice(0, 12).map(candidate => ({
    midi: candidate.midi,
    confidence: max > 0 ? candidate.confidence / max : 0,
  }))
}

function harmonicDifferenceScore(
  samples: Float32Array,
  sampleRate: number,
  postTime: number,
  preTime: number,
  frameSize: number,
  midi: number
) {
  const f0 = midiToFrequency(midi)
  let score = 0
  for (let harmonic = 1; harmonic <= 8; harmonic++) {
    const frequency = f0 * harmonic
    if (frequency > 3000) break
    const post = goertzelPower(samples, sampleRate, postTime, frameSize, frequency)
    const pre = goertzelPower(samples, sampleRate, preTime, frameSize, frequency)
    const diff = Math.max(0, post - pre * 0.65)
    score += diff / Math.sqrt(harmonic)
  }
  return score
}

function harmonicScore(
  samples: Float32Array,
  sampleRate: number,
  time: number,
  frameSize: number,
  midi: number
) {
  const f0 = midiToFrequency(midi)
  let score = 0
  for (let harmonic = 1; harmonic <= 8; harmonic++) {
    const frequency = f0 * harmonic
    if (frequency > 3000) break
    const power = goertzelPower(samples, sampleRate, time, frameSize, frequency)
    score += power / Math.sqrt(harmonic)
  }
  return score
}

function goertzelPower(
  samples: Float32Array,
  sampleRate: number,
  centerTime: number,
  frameSize: number,
  frequency: number
) {
  if (samples.length < frameSize) return 0
  let start = Math.floor(centerTime * sampleRate - frameSize / 2)
  start = Math.max(0, Math.min(samples.length - frameSize, start))
  const omega = 2 * Math.PI * frequency / sampleRate
  const coefficient = 2 * Math.cos(omega)
  let s0 = 0
  let s1 = 0
  let s2 = 0
  for (let i = 0; i < frameSize; i++) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, frameSize - 1))
    s0 = (samples[start + i] ?? 0) * window + coefficient * s1 - s2
    s2 = s1
    s1 = s0
  }
  return s1 * s1 + s2 * s2 - coefficient * s1 * s2
}

function percentile(values: number[], p: number) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))
  return sorted[index] ?? 0
}

function midiToFrequency(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12)
}
