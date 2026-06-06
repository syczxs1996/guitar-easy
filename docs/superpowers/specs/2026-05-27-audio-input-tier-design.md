# Audio Input Tier Design

## Goal

The transcription entry point should ask what kind of audio the user is providing before running analysis. The app must not treat every file as a clean monophonic melody, because humming, single-note guitar, strummed guitar, and full commercial songs need different algorithms.

## Tiers

### 1. Single-Note Melody

Use this for humming, whistling, keyboard single notes, and guitar single-note lines. This tier uses the existing `PitchTracker` and pitch-sample pipeline:

```text
microphone or decoded mono audio
-> pitch samples
-> quantized notes
-> key detection
-> jianpu tokens
-> simple guitar draft
```

This is the only tier that should promise quick jianpu output in the current app.

### 2. Guitar Clip

Use this for guitar recordings. The user should be able to choose whether the clip is a single-note line or a chord/strumming clip.

Single-note guitar clips can reuse Tier 1. Chord and strumming clips should not use raw pitch detection as the main result because multiple notes are sounding at once. The first implementation should show the planned route and collect the clip for later chord/beat analysis.

### 3. Full Song / Multi-Track Audio

Use this for a complete MP3 such as `tests/fixtures/audio/周杰伦+-+晴天.mp3`. This tier must be explicit that mixed commercial audio needs a larger MIR pipeline:

```text
full song
-> source separation
-> vocal melody tracking
-> beat and bar detection
-> bass / chord analysis
-> section grouping
-> editable guitar score draft
```

The app should not push this tier through the single-note detector as if the result were reliable. A diagnostic baseline can still be offered later, but it must be labeled as noisy.

## UI Shape

`/transcribe` should start with three mode choices:

- `哼唱/单音旋律`: immediate pitch detection and jianpu generation.
- `吉他片段`: choose single-note or chord/strumming path.
- `完整歌曲`: planned multi-track analysis path, with the Qing Tian fixture treated only as test input.

The current recording controls and result panels belong under the single-note branch. The other two branches should explain the next processing step without using prebuilt song data.

## Non-Goals

- Do not reintroduce `data/songs` or any prewritten song score.
- Do not special-case Qing Tian in runtime transcription logic.
- Do not claim full-song transcription quality until source separation, beat detection, and chord analysis are implemented.
