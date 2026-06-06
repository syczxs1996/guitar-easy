import type { Note } from '../audio/quantize'
import type { TabEvent } from '../types'

export interface GuitarTabPosition {
  string: number
  fret: number
  midi: number
  correctedMidi: number
}

export interface GuitarTabMeasure {
  subs: number
  events: TabEvent[]
}

const STANDARD_TUNING = [
  { string: 1, midi: 64 }, // E4
  { string: 2, midi: 59 }, // B3
  { string: 3, midi: 55 }, // G3
  { string: 4, midi: 50 }, // D3
  { string: 5, midi: 45 }, // A2
  { string: 6, midi: 40 }, // E2
]

const LOWEST_GUITAR_MIDI = 40
const HIGHEST_DRAFT_MIDI = 88

export function notesToGuitarTab(notes: Note[]): {
  positions: GuitarTabPosition[]
  measures: GuitarTabMeasure[]
} {
  const positions: GuitarTabPosition[] = []
  let previous: GuitarTabPosition | null = null

  for (const note of notes) {
    const correctedMidi = normalizeToGuitarRange(note.midi)
    const candidates = playablePositions(correctedMidi)
    if (candidates.length === 0) continue
    const position = choosePosition(note.midi, correctedMidi, candidates, previous)
    positions.push(position)
    previous = position
  }

  return {
    positions,
    measures: positionsToMeasures(positions),
  }
}

function normalizeToGuitarRange(midi: number): number {
  let corrected = midi
  while (corrected < LOWEST_GUITAR_MIDI) corrected += 12
  while (corrected > HIGHEST_DRAFT_MIDI) corrected -= 12
  return corrected
}

function playablePositions(midi: number): Array<Omit<GuitarTabPosition, 'midi'>> {
  return STANDARD_TUNING
    .map(open => ({
      string: open.string,
      fret: midi - open.midi,
      correctedMidi: midi,
    }))
    .filter(pos => pos.fret >= 0 && pos.fret <= 20)
}

function choosePosition(
  originalMidi: number,
  correctedMidi: number,
  candidates: Array<Omit<GuitarTabPosition, 'midi'>>,
  previous: GuitarTabPosition | null
): GuitarTabPosition {
  const scored = candidates.map(candidate => {
    const lowPositionPenalty = candidate.fret <= 12 ? 0 : 20 + (candidate.fret - 12) * 3
    const openStringPenalty = candidate.fret === 0 ? -2 : 0
    const fretPenalty = candidate.fret * 0.7
    const movementPenalty = previous
      ? Math.abs(candidate.fret - previous.fret) * 1.1 + Math.abs(candidate.string - previous.string) * 1.4
      : 0
    return {
      ...candidate,
      midi: originalMidi,
      score: lowPositionPenalty + openStringPenalty + fretPenalty + movementPenalty,
    }
  })
  scored.sort((a, b) => a.score - b.score)
  const best = scored[0]
  return {
    string: best.string,
    fret: best.fret,
    midi: originalMidi,
    correctedMidi,
  }
}

function positionsToMeasures(positions: GuitarTabPosition[]): GuitarTabMeasure[] {
  const eventsPerMeasure = 4
  const subsPerMeasure = 8
  const measures: GuitarTabMeasure[] = []

  positions.forEach((position, index) => {
    const measureIndex = Math.floor(index / eventsPerMeasure)
    const sub = (index % eventsPerMeasure) * 2
    if (!measures[measureIndex]) measures[measureIndex] = { subs: subsPerMeasure, events: [] }
    measures[measureIndex].events.push({
      type: 'pluck',
      sub,
      string: position.string,
      fret: position.fret,
    })
  })

  return measures
}
