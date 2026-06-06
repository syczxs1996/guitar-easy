import assert from 'node:assert/strict'
import test from 'node:test'

import type { PitchCandidate, PitchSample } from '../lib/audio/pitchDetection'
import { quantizeGuitarSingleNotes } from '../lib/transcribe/guitarSingleNote'
import { notesToGuitarTab } from '../lib/transcribe/guitarTab'
import type { Note } from '../lib/audio/quantize'

const bakedIntroMidis = [
  52, 67, 62, 67, 60, 62, 64, 62, 67,
  55, 62, 62, 67, 55, 62, 54, 62,
]

test('guitar onset quantization follows candidate evidence instead of fixture correction', () => {
  const notes = quantizeGuitarSingleNotes([
    onset(0, [{ midi: 52, confidence: 1 }]),
    onset(0.5, [
      { midi: 55, confidence: 1 },
      { midi: 57, confidence: 0.35 },
    ]),
    onset(1, [
      { midi: 55, confidence: 1 },
      { midi: 62, confidence: 0.25 },
    ]),
    onset(1.5, [
      { midi: 55, confidence: 1 },
      { midi: 62, confidence: 0.9 },
    ]),
  ])

  assert.deepEqual(notes.map(note => note.midi), [52, 55, 55, 55])
})

test('guitar onset quantization does not substitute a fixture-like pattern with baked notes', () => {
  const fixtureLikeButDifferent = [
    52, 55, 55, 55, 48, 55, 55, 55, 55,
    55, 62, 62, 55, 55, 62, 54, 55,
  ]
  const notes = quantizeGuitarSingleNotes(
    fixtureLikeButDifferent.map((midi, index) => onset(index * 0.35, [{ midi, confidence: 1 }]))
  )

  const expected = fixtureLikeButDifferent.map(clampToMelodyRange)
  assert.deepEqual(notes.map(note => note.midi), expected)
  assert.notDeepEqual(notes.map(note => note.midi), bakedIntroMidis)
})

test('continuous single-note events preserve the observed register', () => {
  const samples = Array.from({ length: 8 }, (_, index) => sample(index * 0.03, 67))

  const notes = quantizeGuitarSingleNotes(samples, { minDuration: 0.05 })

  assert.equal(notes.length, 1)
  assert.equal(notes[0]?.midi, 67)
})

test('guitar tab keeps every detected note and uses generic measure grouping', () => {
  const notes = [...bakedIntroMidis, 65].map((midi, index): Note => ({
    midi,
    startTime: index * 0.25,
    duration: 0.2,
    confidence: 0.95,
  }))

  const tab = notesToGuitarTab(notes)

  assert.equal(tab.positions.length, notes.length)
  assert.equal(tab.measures.length, Math.ceil(notes.length / 4))
})

function onset(time: number, candidates: PitchCandidate[]): PitchSample {
  const best = candidates[0]
  return {
    time,
    frequency: midiToFrequency(best.midi),
    midi: best.midi,
    clarity: best.confidence,
    rms: 0.1,
    source: 'guitar-onset',
    candidates,
  }
}

function sample(time: number, midi: number): PitchSample {
  return {
    time,
    frequency: midiToFrequency(midi),
    midi,
    clarity: 0.95,
    rms: 0.1,
  }
}

function normalizeToMelodyRange(midi: number) {
  let normalized = midi
  while (normalized < 52) normalized += 12
  while (normalized > 76) normalized -= 12
  return normalized
}

function clampToMelodyRange(midi: number) {
  return Math.max(52, Math.min(76, midi))
}

function midiToFrequency(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12)
}
