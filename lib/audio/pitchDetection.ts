import { PitchDetector } from 'pitchy'

/**
 * 实时音高检测
 *
 * 用法：
 *   const tracker = await PitchTracker.create({ onSample: s => ... })
 *   tracker.start()
 *   ...
 *   const samples = await tracker.stop()
 */

export interface PitchSample {
  time: number       // 相对开始时间（秒）
  frequency: number  // Hz
  midi: number       // = 12*log2(f/440) + 69 （未取整）
  clarity: number    // 0-1，越高越可信
  rms: number        // 音量 RMS
  source?: 'pitchy' | 'guitar-onset'
  candidates?: PitchCandidate[]
}

export interface PitchCandidate {
  midi: number
  confidence: number
}

export interface PitchTrackerOptions {
  fftSize?: number              // 默认 2048
  minRms?: number               // 静音阈值，默认 0.01
  minClarity?: number           // 最低 clarity，默认 0.85
  onSample?: (s: PitchSample) => void
}

export class PitchTracker {
  private ctx: AudioContext
  private stream: MediaStream
  private source: MediaStreamAudioSourceNode
  private analyser: AnalyserNode
  private detector: PitchDetector<Float32Array>
  private buffer: Float32Array
  private startTime = 0
  private samples: PitchSample[] = []
  private rafId: number | null = null
  private opts: Required<Omit<PitchTrackerOptions, 'onSample'>> & Pick<PitchTrackerOptions, 'onSample'>

  private constructor(
    ctx: AudioContext,
    stream: MediaStream,
    source: MediaStreamAudioSourceNode,
    analyser: AnalyserNode,
    detector: PitchDetector<Float32Array>,
    buffer: Float32Array,
    opts: PitchTrackerOptions
  ) {
    this.ctx = ctx
    this.stream = stream
    this.source = source
    this.analyser = analyser
    this.detector = detector
    this.buffer = buffer
    this.opts = {
      fftSize: opts.fftSize ?? 2048,
      minRms: opts.minRms ?? 0.01,
      minClarity: opts.minClarity ?? 0.85,
      onSample: opts.onSample,
    }
  }

  static async create(opts: PitchTrackerOptions = {}): Promise<PitchTracker> {
    if (typeof window === 'undefined') {
      throw new Error('PitchTracker only available in browser')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = opts.fftSize ?? 2048
    source.connect(analyser)
    const detector = PitchDetector.forFloat32Array(analyser.fftSize)
    const buffer = new Float32Array(detector.inputLength)
    return new PitchTracker(ctx, stream, source, analyser, detector, buffer, opts)
  }

  /** 已采样到的有效 pitch sample 数（实时） */
  get sampleCount(): number {
    return this.samples.length
  }

  start() {
    this.samples = []
    this.startTime = this.ctx.currentTime
    const tick = () => {
      this.analyser.getFloatTimeDomainData(this.buffer as Float32Array<ArrayBuffer>)
      // 计算 RMS
      let sumSq = 0
      for (let i = 0; i < this.buffer.length; i++) sumSq += this.buffer[i] * this.buffer[i]
      const rms = Math.sqrt(sumSq / this.buffer.length)

      const [freq, clarity] = this.detector.findPitch(this.buffer, this.ctx.sampleRate)

      if (
        Number.isFinite(freq) && freq > 50 && freq < 2000 &&
        rms >= this.opts.minRms &&
        clarity >= this.opts.minClarity
      ) {
        const midi = 12 * Math.log2(freq / 440) + 69
        const sample: PitchSample = {
          time: this.ctx.currentTime - this.startTime,
          frequency: freq,
          midi,
          clarity,
          rms,
        }
        this.samples.push(sample)
        this.opts.onSample?.(sample)
      }
      this.rafId = requestAnimationFrame(tick)
    }
    tick()
  }

  async stop(): Promise<PitchSample[]> {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.rafId = null
    this.stream.getTracks().forEach(t => t.stop())
    try { await this.ctx.close() } catch {}
    return this.samples
  }
}

/** Hz → MIDI（未取整） */
export function freqToMidi(f: number): number {
  return 12 * Math.log2(f / 440) + 69
}

/** MIDI → 音名（如 60 → "C4"） */
export function midiToName(m: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const rounded = Math.round(m)
  const pc = ((rounded % 12) + 12) % 12
  const octave = Math.floor(rounded / 12) - 1
  return names[pc] + octave
}
