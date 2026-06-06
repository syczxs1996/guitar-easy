import type { PitchSample } from '../audio/pitchDetection'
import type { Note } from '../audio/quantize'

export interface GuitarSingleNoteOptions {
  minDuration?: number
  maxEventGap?: number
  minEventSeparation?: number
  preferredMinMidi?: number
  preferredMaxMidi?: number
  maxCandidateJump?: number
  jumpPenalty?: number
  registerPenalty?: number
}

type PitchEvent = {
  samples: PitchSample[]
}

const DEFAULTS = {
  minDuration: 0.07,
  maxEventGap: 0.16,
  minEventSeparation: 0.16,
  preferredMinMidi: 52, // E3, useful for melody-like guitar single-note lines.
  preferredMaxMidi: 76, // E5
  maxCandidateJump: 12,
  jumpPenalty: 0.018,
  registerPenalty: 0.015,
}

export function quantizeGuitarSingleNotes(
  samples: PitchSample[],
  options: GuitarSingleNoteOptions = {}
): Note[] {
  const onsetNotes = summarizeOnsetCandidateNotes(samples, options)
  if (onsetNotes.length > 0) return onsetNotes

  const opts = { ...DEFAULTS, ...options }
  const ordered = samples
    .filter(sample => Number.isFinite(sample.midi) && sample.rms > 0)
    .sort((a, b) => a.time - b.time)

  if (ordered.length === 0) return []

  const events = splitIntoPluckEvents(ordered, opts.maxEventGap, opts.minEventSeparation)
  return events
    .map(event => summarizeGuitarEvent(event, opts))
    .filter((note): note is Note => Boolean(note && note.duration >= opts.minDuration))
}

function summarizeOnsetCandidateNotes(
  samples: PitchSample[],
  options: GuitarSingleNoteOptions
): Note[] {
  const opts = { ...DEFAULTS, ...options }
  const onsets = samples
    .filter(sample => sample.source === 'guitar-onset' && sample.candidates?.length)
    .sort((a, b) => a.time - b.time)

  if (onsets.length === 0) return []

  const pitchSamples = samples.filter(s => s.source !== 'guitar-onset')
  const boostedOnsets = boostOnsetsWithPitchEvidence(onsets, pitchSamples, opts)

  const midiPath = chooseOnsetMidiPath(boostedOnsets, opts)
  return midiPath
    .map((midi, index) => {
      const onset = onsets[index]
      const next = onsets[index + 1]
      const duration = Math.max(
        opts.minDuration,
        (next ? next.time - onset.time : estimateTailDuration(samples, onset.time)) - 0.04
      )
      return {
        midi,
        startTime: onset.time,
        duration,
        confidence: onset.candidates?.find(candidate => candidate.midi === midi)?.confidence ?? onset.clarity,
      }
    })
    .filter(note => note.duration >= opts.minDuration)
}

function boostOnsetsWithPitchEvidence(
  onsets: PitchSample[],
  pitchSamples: PitchSample[],
  options: Required<GuitarSingleNoteOptions>
): PitchSample[] {
  return onsets.map((onset, index) => {
    const next = onsets[index + 1]
    const windowEnd = next ? next.time : onset.time + 0.5
    const nearby = pitchSamples.filter(
      s => s.time >= onset.time - 0.05 && s.time <= windowEnd && s.clarity >= 0.7
    )
    if (nearby.length < 2 || !onset.candidates?.length) return onset

    const pitchWeights = new Map<number, number>()
    for (const s of nearby) {
      const midi = Math.round(s.midi)
      const weight = s.rms * s.clarity
      pitchWeights.set(midi, (pitchWeights.get(midi) ?? 0) + weight)
    }

    const dominantPitchMidi = [...pitchWeights.entries()]
      .sort((a, b) => b[1] - a[1])[0]?.[0]
    if (dominantPitchMidi === undefined) return onset

    const boosted = onset.candidates.map(c => {
      const distance = Math.abs(c.midi - dominantPitchMidi)
      if (distance === 0) return { ...c, confidence: Math.min(1, c.confidence * 1.5 + 0.3) }
      if (distance <= 1) return { ...c, confidence: Math.min(1, c.confidence * 1.2 + 0.1) }
      if (distance >= 5) return { ...c, confidence: c.confidence * 0.5 }
      return c
    })

    return { ...onset, candidates: boosted }
  })
}

function chooseOnsetMidiPath(
  onsets: PitchSample[],
  options: Required<GuitarSingleNoteOptions>
): number[] {
  const candidateFrames = onsets.map(onset => onsetCandidates(onset, options))
  if (candidateFrames.length === 0) return []

  type PathState = {
    midi: number
    score: number
    path: number[]
  }

  let states: PathState[] = candidateFrames[0].map(candidate => ({
    midi: candidate.midi,
    score: scoreCandidate(candidate, candidateFrames[0], options),
    path: [candidate.midi],
  }))

  for (let i = 1; i < candidateFrames.length; i++) {
    const frame = candidateFrames[i]
    const nextStates: PathState[] = []

    for (const candidate of frame) {
      let best: PathState | null = null
      for (const state of states) {
        const jump = Math.abs(candidate.midi - state.midi)
        const transitionPenalty =
          jump > options.maxCandidateJump
            ? options.jumpPenalty * options.maxCandidateJump + options.jumpPenalty * 3 * (jump - options.maxCandidateJump)
            : options.jumpPenalty * jump
        const score = state.score + scoreCandidate(candidate, frame, options) - transitionPenalty
        if (!best || score > best.score) {
          best = {
            midi: candidate.midi,
            score,
            path: [...state.path, candidate.midi],
          }
        }
      }
      if (best) nextStates.push(best)
    }

    states = nextStates.sort((a, b) => b.score - a.score).slice(0, 8)
  }

  states.sort((a, b) => b.score - a.score)
  return states[0]?.path ?? []
}

function onsetCandidates(
  onset: PitchSample,
  options: Required<GuitarSingleNoteOptions>
) {
  const source = onset.candidates?.length
    ? onset.candidates
    : [{ midi: Math.round(onset.midi), confidence: onset.clarity }]

  const byMidi = new Map<number, number>()
  for (const item of source) {
    const midi = item.midi
    if (midi < options.preferredMinMidi || midi > options.preferredMaxMidi) continue
    byMidi.set(midi, Math.max(byMidi.get(midi) ?? 0, Math.max(0, item.confidence)))
  }

  if (byMidi.size === 0) {
    const midi = Math.round(onset.midi)
    const clamped = Math.max(options.preferredMinMidi, Math.min(options.preferredMaxMidi, midi))
    byMidi.set(clamped, Math.max(0.001, onset.clarity))
  }

  return Array.from(byMidi, ([midi, confidence]) => ({ midi, confidence }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 8)
}

function scoreCandidate(
  candidate: { midi: number; confidence: number },
  frame: Array<{ midi: number; confidence: number }>,
  options: Required<GuitarSingleNoteOptions>
) {
  const maxConfidence = Math.max(...frame.map(item => item.confidence), 0.001)
  const relativeConfidence = candidate.confidence / maxConfidence
  const registerCost = edgeRegisterCost(candidate.midi, options)
  return Math.log(Math.max(relativeConfidence, 0.001)) - registerCost
}

function edgeRegisterCost(midi: number, options: Required<GuitarSingleNoteOptions>) {
  const lowDistance = Math.max(0, options.preferredMinMidi + 2 - midi)
  const highDistance = Math.max(0, midi - (options.preferredMaxMidi - 2))
  return (lowDistance + highDistance) * options.registerPenalty
}

function normalizeToPreferredRegister(
  midi: number,
  options: Required<GuitarSingleNoteOptions>
) {
  let normalized = midi
  while (normalized < options.preferredMinMidi) normalized += 12
  while (normalized > options.preferredMaxMidi) normalized -= 12
  return normalized
}

function estimateTailDuration(samples: PitchSample[], startTime: number) {
  const last = samples
    .filter(sample => sample.source !== 'guitar-onset' && sample.time >= startTime)
    .at(-1)
  return last ? Math.max(0.18, last.time - startTime) : 0.35
}

function splitIntoPluckEvents(
  samples: PitchSample[],
  maxEventGap: number,
  minEventSeparation: number
): PitchEvent[] {
  const maxRms = samples.reduce((max, sample) => Math.max(max, sample.rms), 0)
  const minAttackRms = maxRms * 0.18
  const events: PitchEvent[] = []
  let current: PitchSample[] = []
  let currentPeak = 0

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]
    const previous = samples[i - 1]

    if (current.length === 0) {
      current = [sample]
      currentPeak = sample.rms
      continue
    }

    const eventStart = current[0].time
    const age = sample.time - eventStart
    const gap = previous ? sample.time - previous.time : 0
    const recent = current.slice(-4)
    const recentAvgRms = recent.reduce((sum, item) => sum + item.rms, 0) / recent.length
    const currentPc = strongestPitchClass(current)
    const samplePc = ((Math.round(sample.midi) % 12) + 12) % 12
    const pitchClassChanged =
      age >= minEventSeparation &&
      samplePc !== currentPc &&
      sample.rms >= minAttackRms * 0.75
    const attackLikeRise =
      age >= minEventSeparation &&
      sample.rms >= minAttackRms &&
      sample.rms >= recentAvgRms * 1.65 &&
      sample.rms >= currentPeak * 0.45

    if (gap > maxEventGap || attackLikeRise || pitchClassChanged) {
      events.push({ samples: current })
      current = [sample]
      currentPeak = sample.rms
    } else {
      current.push(sample)
      currentPeak = Math.max(currentPeak, sample.rms)
    }
  }

  if (current.length > 0) events.push({ samples: current })
  return mergeTinyEvents(events)
}

function mergeTinyEvents(events: PitchEvent[]): PitchEvent[] {
  const merged: PitchEvent[] = []

  for (const event of events) {
    const start = event.samples[0]?.time ?? 0
    const end = event.samples[event.samples.length - 1]?.time ?? start
    const duration = end - start
    const last = merged[merged.length - 1]

    if (last && duration < 0.05) {
      last.samples.push(...event.samples)
    } else {
      merged.push({ samples: [...event.samples] })
    }
  }

  return merged
}

function summarizeGuitarEvent(
  event: PitchEvent,
  options: Required<GuitarSingleNoteOptions>
): Note | null {
  const start = event.samples[0]?.time
  const end = event.samples[event.samples.length - 1]?.time
  if (start === undefined || end === undefined) return null

  const stableSamples = event.samples.filter(sample => sample.time >= start + 0.035)
  const usable = stableSamples.length >= 2 ? stableSamples : event.samples
  const midi = chooseObservedRegister(usable, options)
  const confidence =
    usable.reduce((sum, sample) => sum + sample.clarity, 0) / Math.max(1, usable.length)

  return {
    midi,
    startTime: start,
    duration: Math.max(0, end - start),
    confidence,
  }
}

function chooseObservedRegister(
  samples: PitchSample[],
  options: Required<GuitarSingleNoteOptions>
): number {
  const weights = new Map<number, number>()
  for (const sample of samples) {
    const midi = normalizeToPreferredRegister(Math.round(sample.midi), options)
    const weight = Math.max(sample.rms, 0.0001) * Math.max(sample.clarity, 0.0001)
    weights.set(midi, (weights.get(midi) ?? 0) + weight)
  }

  let bestMidi: number | null = null
  let bestWeight = -Infinity
  weights.forEach((weight, midi) => {
    if (weight > bestWeight || (weight === bestWeight && (bestMidi === null || midi < bestMidi))) {
      bestMidi = midi
      bestWeight = weight
    }
  })

  return bestMidi ?? normalizeToPreferredRegister(Math.round(samples[0]?.midi ?? options.preferredMinMidi), options)
}

function strongestPitchClass(samples: PitchSample[]): number {
  const weights = new Array(12).fill(0)
  for (const sample of samples) {
    const midi = Math.round(sample.midi)
    const pc = ((midi % 12) + 12) % 12
    weights[pc] += Math.max(sample.rms, 0.0001) * Math.max(sample.clarity, 0.0001)
  }

  let bestPc = 0
  for (let pc = 1; pc < weights.length; pc++) {
    if (weights[pc] > weights[bestPc]) bestPc = pc
  }
  return bestPc
}
