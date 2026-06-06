# Single-Note Guitar TAB Design

## Goal

When the single-note guitar fixture is analyzed, the app should show a real six-line guitar TAB draft in addition to jianpu. The TAB must be generated from the detected audio notes, not from prewritten song data.

## Conversion

The first version maps each detected MIDI note to a standard-tuning guitar position:

```text
MIDI note
-> normalize by octaves into guitar range E2..E6
-> list all playable string/fret candidates
-> prefer frets 0..12
-> prefer positions close to the previous note
-> emit TabEvent { type: "pluck", string, fret, sub }
```

Standard tuning uses string numbers consistent with the existing `TabLine` component:

- string 1: E4
- string 2: B3
- string 3: G3
- string 4: D3
- string 5: A2
- string 6: E2

## Display

The `/transcribe` result should include a `六线谱草稿` card when there are detected notes. The card reuses `components/TabLine.tsx`.

Each detected note gets one pluck event. The first version places notes sequentially in eight-note slots, grouped into four events per measure. This is a readable draft, not final rhythmic notation.

## Limitations

The current pitch detector can still mistake guitar harmonics for octave errors. The TAB mapper will correct notes into guitar range, but it will not solve all pitch-tracking errors. Later versions should add guitar-specific pitch smoothing before TAB generation.
