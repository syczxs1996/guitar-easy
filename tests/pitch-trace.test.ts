import assert from 'node:assert/strict'
import test from 'node:test'

import type { PitchSample } from '../lib/audio/pitchDetection'
import type { Note } from '../lib/audio/quantize'
import { buildPitchTrace } from '../lib/audio/pitchTrace'

test('pitch trace maps samples into normalized chart points', () => {
  const trace = buildPitchTrace([
    sample(0, 60),
    sample(0.5, 64),
    sample(1, 67),
  ], [])

  assert.equal(trace.sampleCount, 3)
  assert.equal(trace.duration, 1)
  assert.equal(trace.points[0]?.x, 0)
  assert.equal(trace.points.at(-1)?.x, 100)
  assert(trace.points[0]!.y > trace.points.at(-1)!.y)
})

test('pitch trace splits line segments across pitch dropouts', () => {
  const trace = buildPitchTrace([
    sample(0, 60),
    sample(0.05, 61),
    sample(0.5, 62),
  ], [], { maxSampleGap: 0.12 })

  assert.equal(trace.segments.length, 2)
  assert.deepEqual(trace.segments.map((segment: typeof trace.segments[number]) => segment.length), [2, 1])
})

test('pitch trace overlays recognized notes on the same coordinate system', () => {
  const notes: Note[] = [
    { midi: 60, startTime: 0.25, duration: 0.5, confidence: 0.9 },
  ]
  const trace = buildPitchTrace([
    sample(0, 60),
    sample(1, 67),
  ], notes)

  assert.equal(trace.noteBlocks.length, 1)
  assert.equal(trace.noteBlocks[0]?.x, 25)
  assert.equal(trace.noteBlocks[0]?.width, 50)
  assert.equal(trace.noteBlocks[0]?.label, 'C4')
})

function sample(time: number, midi: number): PitchSample {
  return {
    time,
    frequency: 440 * Math.pow(2, (midi - 69) / 12),
    midi,
    clarity: 0.9,
    rms: 0.1,
  }
}
