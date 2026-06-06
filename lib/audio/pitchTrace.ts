import type { Note } from './quantize'
import type { PitchSample } from './pitchDetection'

export interface PitchTracePoint {
  time: number
  midi: number
  x: number
  y: number
  clarity: number
  rms: number
}

export interface PitchTraceNoteBlock {
  midi: number
  label: string
  x: number
  y: number
  width: number
  confidence: number
}

export interface PitchTrace {
  duration: number
  minMidi: number
  maxMidi: number
  sampleCount: number
  points: PitchTracePoint[]
  segments: PitchTracePoint[][]
  noteBlocks: PitchTraceNoteBlock[]
}

export interface PitchTraceOptions {
  minMidiPadding?: number
  maxSampleGap?: number
}

export function buildPitchTrace(
  samples: PitchSample[],
  notes: Note[],
  options: PitchTraceOptions = {}
): PitchTrace {
  const pitchSamples = samples
    .filter(sample =>
      sample.source !== 'guitar-onset' &&
      Number.isFinite(sample.time) &&
      Number.isFinite(sample.midi)
    )
    .sort((a, b) => a.time - b.time)
  const padding = options.minMidiPadding ?? 2
  const duration = computeDuration(pitchSamples, notes)
  const midiValues = [
    ...pitchSamples.map(sample => sample.midi),
    ...notes.map(note => note.midi),
  ]
  const rawMinMidi = midiValues.length > 0 ? Math.min(...midiValues) : 60
  const rawMaxMidi = midiValues.length > 0 ? Math.max(...midiValues) : 72
  const minMidi = Math.floor(rawMinMidi - padding)
  const maxMidi = Math.ceil(rawMaxMidi + padding)

  const points = pitchSamples.map(sample => ({
    time: sample.time,
    midi: sample.midi,
    x: timeToX(sample.time, duration),
    y: midiToY(sample.midi, minMidi, maxMidi),
    clarity: sample.clarity,
    rms: sample.rms,
  }))
  const segments = splitSegments(points, options.maxSampleGap ?? 0.18)
  const noteBlocks = notes.map(note => ({
    midi: note.midi,
    label: midiToName(note.midi),
    x: timeToX(note.startTime, duration),
    y: midiToY(note.midi, minMidi, maxMidi),
    width: Math.max(1, (note.duration / Math.max(duration, 0.001)) * 100),
    confidence: note.confidence,
  }))

  return {
    duration,
    minMidi,
    maxMidi,
    sampleCount: pitchSamples.length,
    points,
    segments,
    noteBlocks,
  }
}

function computeDuration(samples: PitchSample[], notes: Note[]) {
  const lastSample = samples.at(-1)?.time ?? 0
  const lastNote = notes.reduce(
    (max, note) => Math.max(max, note.startTime + note.duration),
    0
  )
  return Math.max(lastSample, lastNote, 0.001)
}

function splitSegments(points: PitchTracePoint[], maxSampleGap: number) {
  const segments: PitchTracePoint[][] = []
  let current: PitchTracePoint[] = []

  for (const point of points) {
    const previous = current.at(-1)
    if (previous && point.time - previous.time > maxSampleGap) {
      segments.push(current)
      current = []
    }
    current.push(point)
  }

  if (current.length > 0) segments.push(current)
  return segments
}

function timeToX(time: number, duration: number) {
  return clamp((time / Math.max(duration, 0.001)) * 100, 0, 100)
}

function midiToY(midi: number, minMidi: number, maxMidi: number) {
  const span = Math.max(1, maxMidi - minMidi)
  return clamp(100 - ((midi - minMidi) / span) * 100, 0, 100)
}

function midiToName(midi: number) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const rounded = Math.round(midi)
  const pc = ((rounded % 12) + 12) % 12
  const octave = Math.floor(rounded / 12) - 1
  return `${names[pc]}${octave}`
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}
