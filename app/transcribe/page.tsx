'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { PitchTracker, midiToName, type PitchSample } from '@/lib/audio/pitchDetection'
import { detectPitchSamplesFromAudioBuffer } from '@/lib/audio/offlinePitch'
import { buildPitchTrace, type PitchTrace } from '@/lib/audio/pitchTrace'
import type { Note } from '@/lib/audio/quantize'
import type { KeyResult } from '@/lib/transcribe/keyDetection'
import { detectKey } from '@/lib/transcribe/keyDetection'
import { transcribeSamples, type TranscriptionPipelineResult } from '@/lib/transcribe/pipeline'
import { notesToSolfege } from '@/lib/transcribe/solfege'
import { notesToGuitarTab } from '@/lib/transcribe/guitarTab'
import { quantizeGuitarSingleNotes } from '@/lib/transcribe/guitarSingleNote'
import { suggestChords } from '@/lib/transcribe/chordSuggestion'
import { SolfegeToken } from '@/components/SolfegeToken'
import { TabLine } from '@/components/TabLine'

type Stage = 'idle' | 'recording' | 'done'
type InputMode = 'single' | 'guitar' | 'song'
type GuitarClipKind = 'single-note' | 'chord'

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const AUDIO_FIXTURES = ['4yin.m4a', 'danyinyanzou.m4a', 'danyinyanzou2.m4a'] as const
type AudioFixture = (typeof AUDIO_FIXTURES)[number]

const INPUT_MODES: Array<{
  id: InputMode
  badge: string
  title: string
  summary: string
}> = [
  {
    id: 'single',
    badge: '1',
    title: '哼唱/单音旋律',
    summary: '单一音高输入，直接生成简谱草稿',
  },
  {
    id: 'guitar',
    badge: '6',
    title: '吉他片段',
    summary: '区分单音线条和扫弦/分解和弦',
  },
  {
    id: 'song',
    badge: 'M',
    title: '完整歌曲',
    summary: '多音轨音频，进入分离与扒歌流程',
  },
]

export default function TranscribePage() {
  const [inputMode, setInputMode] = useState<InputMode>('single')
  const [guitarClipKind, setGuitarClipKind] = useState<GuitarClipKind>('single-note')
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [livePitch, setLivePitch] = useState<{ midi: number; name: string; clarity: number } | null>(null)
  const [samples, setSamples] = useState<PitchSample[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [autoKey, setAutoKey] = useState<KeyResult | null>(null)
  const [pipeline, setPipeline] = useState<TranscriptionPipelineResult | null>(null)
  const [sourceLabel, setSourceLabel] = useState('本次录音')
  const [analyzingFixture, setAnalyzingFixture] = useState<AudioFixture | null>(null)
  const [fixtureStatus, setFixtureStatus] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)        // 录音过程中的实时计时（秒）
  const [liveCount, setLiveCount] = useState(0)    // 录音过程中已采样计数
  const [recordedDuration, setRecordedDuration] = useState(0)  // 完成后的总时长
  // 用户覆盖的调：{ key, mode } 仅前两项；refMidi 由 notes 重新计算
  const [override, setOverride] = useState<{ key: string; mode: 'major' | 'minor' } | null>(null)

  const effectiveKey: KeyResult | null = useMemo(() => {
    if (!autoKey) return null
    if (!override) return autoKey
    const tonicPC = NOTE_NAMES.indexOf(override.key)
    if (tonicPC < 0) return autoKey
    // 基于覆盖的主音重新计算 refMidi
    const sorted = notes.map(n => n.midi).sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)] ?? 60
    const baseOctave = Math.floor((median - tonicPC) / 12)
    return {
      key: override.key,
      mode: override.mode,
      confidence: 0,
      tonicPC,
      refMidi: baseOctave * 12 + tonicPC,
    }
  }, [autoKey, override, notes])

  const solfege = useMemo(
    () => (effectiveKey && notes.length > 0 ? notesToSolfege(notes, effectiveKey) : []),
    [effectiveKey, notes]
  )
  const notePitchDetails = useMemo(
    () => notes.map(note => summarizeDetectedPitch(samples, note)),
    [samples, notes]
  )
  const draftBars = useMemo(() => {
    if (!pipeline?.chords || solfege.length === 0) return []
    const chords = pipeline.chords.progression
    const groupSize = Math.max(1, Math.ceil(solfege.length / Math.max(1, chords.length)))
    return chords.map((bar, i) => ({
      chord: bar.chord,
      reason: bar.reason,
      notes: solfege.slice(i * groupSize, (i + 1) * groupSize),
    })).filter(bar => bar.notes.length > 0)
  }, [pipeline, solfege])
  const guitarTab = useMemo(() => notesToGuitarTab(notes), [notes])
  const pitchTrace = useMemo(() => buildPitchTrace(samples, notes), [samples, notes])
  const showPitchResults =
    inputMode === 'single' || (inputMode === 'guitar' && guitarClipKind === 'single-note')
  const isAnalyzingFixture = analyzingFixture !== null

  const trackerRef = useRef<PitchTracker | null>(null)
  const liveBufferRef = useRef<{ midi: number; clarity: number; t: number }[]>([])
  const autoFixtureStartedRef = useRef(false)

  const resetTranscription = () => {
    setError(null)
    setSamples([])
    setNotes([])
    setAutoKey(null)
    setPipeline(null)
    setSourceLabel('本次录音')
    setAnalyzingFixture(null)
    setFixtureStatus(null)
    setOverride(null)
    setLivePitch(null)
    setElapsed(0)
    setLiveCount(0)
    setRecordedDuration(0)
    setStage('idle')
  }

  const switchInputMode = (mode: InputMode) => {
    if (mode === inputMode) return
    const tracker = trackerRef.current
    if (tracker) {
      void tracker.stop()
      trackerRef.current = null
    }
    setInputMode(mode)
    resetTranscription()
  }

  // 实时 UI 更新：当前音高 + 计时 + 采样计数
  useEffect(() => {
    if (stage !== 'recording') return
    const startedAt = performance.now()
    const id = setInterval(() => {
      setElapsed((performance.now() - startedAt) / 1000)
      const tracker = trackerRef.current
      if (tracker) setLiveCount(tracker.sampleCount)
      const buf = liveBufferRef.current
      if (buf.length > 0) {
        const last = buf[buf.length - 1]
        const midi = Math.round(last.midi)
        setLivePitch({ midi, name: midiToName(midi), clarity: last.clarity })
        liveBufferRef.current = []
      }
    }, 80)
    return () => clearInterval(id)
  }, [stage])

  const start = async () => {
    resetTranscription()
    try {
      const tracker = await PitchTracker.create({
        onSample: s => liveBufferRef.current.push({ midi: s.midi, clarity: s.clarity, t: s.time }),
      })
      trackerRef.current = tracker
      tracker.start()
      setStage('recording')
    } catch (e: any) {
      setError(e?.message ?? String(e))
      setStage('idle')
    }
  }

  const stop = async () => {
    const tracker = trackerRef.current
    if (!tracker) return
    const recorded = await tracker.stop()
    trackerRef.current = null
    finalize(recorded)
  }

  const finalize = (
    recorded: PitchSample[],
    label = '本次录音',
    modeOverride?: { inputMode: InputMode; guitarClipKind: GuitarClipKind }
  ) => {
    setSamples(recorded)
    setSourceLabel(label)
    setRecordedDuration(
      recorded.length > 0 ? recorded[recorded.length - 1].time : elapsed
    )
    const result = transcribeForCurrentMode(recorded, modeOverride)
    setPipeline(result)
    setNotes(result.notes)
    setAutoKey(result.key)
    setOverride(null)
    setStage('done')
    return result
  }

  const transcribeForCurrentMode = (
    recorded: PitchSample[],
    modeOverride?: { inputMode: InputMode; guitarClipKind: GuitarClipKind }
  ) => {
    const result = transcribeSamples(recorded)
    const activeInputMode = modeOverride?.inputMode ?? inputMode
    const activeGuitarClipKind = modeOverride?.guitarClipKind ?? guitarClipKind
    if (activeInputMode === 'guitar' && activeGuitarClipKind === 'single-note') {
      const guitarNotes = quantizeGuitarSingleNotes(recorded)
      if (guitarNotes.length > 0) {
        return buildPipelineResultFromNotes(guitarNotes)
      }
    }
    return result
  }

  /** 演示模式：合成一段通用单音旋律的 PitchSample，跑完整算法管道 */
  const runDemo = (preset: 'cMajor' | 'pentatonic') => {
    setError(null)
    const synthetic = generateDemoSamples(preset)
    finalize(synthetic, '演示音高')
  }

  const analyzeFixture = async (fixture: AudioFixture) => {
    resetTranscription()
    setInputMode('guitar')
    setGuitarClipKind('single-note')
    setAnalyzingFixture(fixture)
    setFixtureStatus(`正在分析 ${fixture}...`)
    try {
      const response = await fetch(`/fixtures/audio/${encodeURIComponent(fixture)}`)
      if (!response.ok) throw new Error(`读取测试音频失败：${response.status}`)
      const arrayBuffer = await response.arrayBuffer()
      const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext
      const ctx = new AudioContextCtor()
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0))
      const detected = detectPitchSamplesFromAudioBuffer(audioBuffer)
      await ctx.close()
      const result = finalize(detected, `tests/fixtures/audio/${fixture}`, {
        inputMode: 'guitar',
        guitarClipKind: 'single-note',
      })
      await reportFixtureAnalysis(fixture, detected, result)
      setFixtureStatus(`已更新 ${fixture} 的分析结果`)
    } catch (e: any) {
      const message = e?.message ?? String(e)
      setError(message)
      setFixtureStatus(`分析 ${fixture} 失败：${message}`)
      setStage('idle')
    } finally {
      setAnalyzingFixture(null)
    }
  }

  useEffect(() => {
    if (autoFixtureStartedRef.current) return
    const fixture = new URLSearchParams(window.location.search).get('fixture')
    if (!fixture || !AUDIO_FIXTURES.includes(fixture as AudioFixture)) return
    autoFixtureStartedRef.current = true
    void analyzeFixture(fixture as AudioFixture)
    // Deliberately runs once on mount so a shared test URL can auto-run one fixture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className="min-h-screen bg-stone-50 pb-24">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center">
          <a href="/" className="w-8 text-stone-600 text-2xl leading-none">‹</a>
          <div className="flex-1 text-center">
            <div className="text-base font-medium text-stone-900">扫谱</div>
            <div className="text-xs text-stone-500">先选素材类型，再进入对应扒歌流程</div>
          </div>
          <div className="w-8" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <section className="space-y-3">
          <div>
            <h1 className="text-xl font-semibold text-stone-900">你想扒什么？</h1>
            <p className="mt-1 text-sm text-stone-500">
              不同音频复杂度走不同算法，避免把完整歌曲误当成单音旋律处理。
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {INPUT_MODES.map(mode => {
              const active = inputMode === mode.id
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => switchInputMode(mode.id)}
                  className={`min-h-[112px] rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? 'border-rose-400 bg-rose-50 text-stone-950 shadow-sm'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  <span
                    className={`mb-3 flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${
                      active ? 'bg-rose-500 text-white' : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {mode.badge}
                  </span>
                  <span className="block text-sm font-semibold">{mode.title}</span>
                  <span className="mt-1 block text-xs leading-5 text-stone-500">{mode.summary}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* 录音控制 */}
        {inputMode === 'single' && (
        <section className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col items-center gap-4">
          <div className="w-full text-left">
            <div className="text-sm font-medium text-stone-900">单音旋律快速识别</div>
            <div className="mt-1 text-xs leading-5 text-stone-500">
              适合哼唱、口哨、键盘单音、吉他单音线条。这里会直接使用基线 pitch 检测生成简谱。
            </div>
          </div>
          {error && (
            <div className="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">{error}</div>
          )}

          {stage === 'idle' && (
            <>
              <button
                onClick={start}
                className="w-20 h-20 rounded-full bg-rose-500 hover:bg-rose-600 active:scale-95 transition-all text-white text-2xl shadow-lg"
                aria-label="开始录音"
              >
                ●
              </button>
              <p className="text-sm text-stone-500 text-center">
                点击开始 · 录一段单音旋律（建议 5-15 秒）<br />
                <span className="text-[11px] text-stone-400">需要麦克风权限</span>
              </p>
              <div className="w-full flex items-center gap-2 pt-3 border-t border-stone-100">
                <span className="text-[11px] text-stone-400 shrink-0">无麦克风？试演示</span>
                <button
                  onClick={() => runDemo('cMajor')}
                  className="px-3 py-1 text-xs rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                >
                  C大调音阶
                </button>
                <button
                  onClick={() => runDemo('pentatonic')}
                  className="px-3 py-1 text-xs rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
                >
                  五声音阶短句
                </button>
              </div>
            </>
          )}

          {stage === 'recording' && (
            <>
              <button
                onClick={stop}
                className="w-20 h-20 rounded-2xl bg-stone-700 hover:bg-stone-800 active:scale-95 transition-all text-white text-2xl shadow-lg flex items-center justify-center animate-pulse"
                aria-label="停止录音"
              >
                ■
              </button>
              <div className="text-center w-full">
                <div className="flex items-center justify-center gap-2 text-xs text-stone-400 mb-1">
                  <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  录音中 · {elapsed.toFixed(1)}s · 已采到 {liveCount} 个音
                </div>
                <div className="text-3xl font-mono font-bold text-rose-600 leading-none h-9">
                  {livePitch ? livePitch.name : <span className="text-stone-300">- -</span>}
                </div>
                <div className="text-[11px] text-stone-400 mt-1 h-4">
                  {livePitch
                    ? `clarity ${(livePitch.clarity * 100).toFixed(0)}%`
                    : liveCount === 0 && elapsed > 1.5
                    ? <span className="text-amber-600">没听到清晰单音 · 检查麦克风或提高音量</span>
                    : '等待发声…'}
                </div>
              </div>
              <p className="text-[11px] text-stone-400 text-center">
                建议至少录 3 秒，每个音稳定保持 0.3 秒以上
              </p>
            </>
          )}

          {stage === 'done' && (
            <button
              onClick={start}
              className="px-5 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-sm transition-colors"
            >
              重新录制
            </button>
          )}
        </section>
        )}

        {inputMode === 'guitar' && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-5">
            {error && (
              <div className="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">{error}</div>
            )}
            <div>
              <div className="text-sm font-medium text-stone-900">吉他片段分析</div>
              <p className="mt-1 text-xs leading-5 text-stone-500">
                吉他既可能是单音旋律，也可能是多个音同时响。先区分片段类型，才能选择正确算法。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setGuitarClipKind('single-note')}
                className={`rounded-lg border px-3 py-3 text-left transition-colors ${
                  guitarClipKind === 'single-note'
                    ? 'border-rose-400 bg-rose-50'
                    : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                }`}
              >
                <span className="block text-sm font-medium text-stone-900">单音线条</span>
                <span className="mt-1 block text-xs leading-5 text-stone-500">前奏旋律、solo 慢速片段</span>
              </button>
              <button
                type="button"
                onClick={() => setGuitarClipKind('chord')}
                className={`rounded-lg border px-3 py-3 text-left transition-colors ${
                  guitarClipKind === 'chord'
                    ? 'border-rose-400 bg-rose-50'
                    : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                }`}
              >
                <span className="block text-sm font-medium text-stone-900">扫弦/分解和弦</span>
                <span className="mt-1 block text-xs leading-5 text-stone-500">需要和弦、低音、节拍分析</span>
              </button>
            </div>
            {guitarClipKind === 'single-note' ? (
              <>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
                  单音吉他片段直接复用基线 pitch 检测。它会从音频本身提取音高样本，再生成简谱和音符明细。
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {AUDIO_FIXTURES.map(fixture => (
                    <button
                      key={fixture}
                      type="button"
                      onClick={() => analyzeFixture(fixture)}
                      disabled={isAnalyzingFixture}
                      className="w-full rounded-lg bg-rose-500 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-stone-300"
                    >
                      {analyzingFixture === fixture ? '分析测试音频中...' : `分析测试素材 ${fixture}`}
                    </button>
                  ))}
                </div>
                {fixtureStatus && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs leading-5 text-stone-600">
                    {fixtureStatus}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800">
                扫弦和分解和弦不能只看一个 pitch。后续这里会接入节拍检测、低音根音识别、和弦候选打分，再输出可弹伴奏草稿。
              </div>
            )}
          </section>
        )}

        {inputMode === 'song' && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div>
              <div className="text-sm font-medium text-stone-900">完整歌曲 / 多音轨</div>
              <p className="mt-1 text-xs leading-5 text-stone-500">
                原曲 MP3 里同时有人声、吉他、钢琴、贝斯、鼓。这里不会把它硬塞进单音检测里。
              </p>
            </div>
            <div className="grid gap-2 text-sm">
              {[
                '先做人声、伴奏、低频等音轨分离',
                '在人声轨上追踪主旋律，生成简谱候选',
                '在伴奏和低频上识别节拍、小节、根音与和弦',
                '把结果合成可编辑的吉他谱草稿，再人工校验',
              ].map((step, i) => (
                <div key={step} className="flex gap-3 rounded-lg bg-stone-50 px-3 py-2 text-stone-700">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-200 text-[11px] text-stone-600">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">
              《晴天》完整版 MP3 会作为这条多音轨流程的测试输入，不会作为预置谱面或隐藏答案参与生成。
            </div>
          </section>
        )}

        {/* 结果展示 */}
        {showPitchResults && stage === 'done' && (
          <>
            {effectiveKey && (
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
                <div className="text-xs text-stone-400">
                  {override ? '手动覆盖' : '自动检测'}
                </div>
                <div className="flex items-baseline gap-4">
                  <div>
                    <div className="text-2xl font-bold text-rose-600">
                      {effectiveKey.key}{effectiveKey.mode === 'minor' ? 'm' : ''}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      {effectiveKey.mode === 'major' ? '大调' : '小调'} · 主音 = 1
                    </div>
                  </div>
                  {!override && autoKey && (
                    <div>
                      <div className="text-base text-stone-700">
                        {(autoKey.confidence * 100).toFixed(0)}%
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5">置信度</div>
                    </div>
                  )}
                  <div>
                    <div className="text-base text-stone-700">{notes.length}</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">音符数</div>
                  </div>
                  {override && (
                    <button
                      onClick={() => setOverride(null)}
                      className="ml-auto text-[11px] text-stone-500 underline hover:text-stone-700"
                    >
                      恢复自动
                    </button>
                  )}
                </div>

                {/* 调切换器：用户可手动覆盖 */}
                <div className="pt-3 border-t border-stone-100">
                  <div className="text-[11px] text-stone-400 mb-2">不对？换个调试试：</div>
                  <div className="flex flex-wrap gap-1.5">
                    {NOTE_NAMES.map(k => {
                      const isMajor = effectiveKey.key === k && effectiveKey.mode === 'major'
                      const isMinor = effectiveKey.key === k && effectiveKey.mode === 'minor'
                      return (
                        <div key={k} className="flex">
                          <button
                            onClick={() => setOverride({ key: k, mode: 'major' })}
                            className={`px-2.5 py-1 text-xs rounded-l-md transition-colors ${
                              isMajor
                                ? 'bg-rose-500 text-white'
                                : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                            }`}
                          >
                            {k}
                          </button>
                          <button
                            onClick={() => setOverride({ key: k, mode: 'minor' })}
                            className={`px-1.5 py-1 text-[11px] rounded-r-md border-l transition-colors ${
                              isMinor
                                ? 'bg-rose-500 text-white border-rose-600'
                                : 'bg-stone-50 hover:bg-stone-200 text-stone-500 border-stone-200'
                            }`}
                          >
                            m
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </section>
            )}

            {samples.length > 0 && (
              <PitchTracePanel trace={pitchTrace} sourceLabel={sourceLabel} />
            )}

            {solfege.length > 0 && (
              <section className="bg-white border border-stone-200 rounded-xl p-5">
                <div className="flex items-center justify-between gap-4 mb-3">
                  <div className="text-xs text-stone-400">简谱</div>
                  <span className="text-[11px] text-stone-400">来自{sourceLabel}</span>
                </div>
                <div className="flex flex-wrap gap-3 text-2xl text-rose-700 font-mono">
                  {solfege.map((s, i) => (
                    <SolfegeToken key={i} token={s.token} />
                  ))}
                </div>
              </section>
            )}

            {guitarTab.measures.length > 0 && (
              <section className="bg-white border border-stone-200 rounded-xl p-5">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-stone-400">六线谱草稿</div>
                    <div className="mt-1 text-[11px] leading-5 text-stone-400">
                      标准调弦 EADGBE，按识别音高自动选择弦和品
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-stone-100 px-2 py-1 text-[11px] text-stone-500">
                    TAB
                  </span>
                </div>
                <div className="overflow-x-auto no-scrollbar rounded-lg border border-stone-100 bg-stone-50 px-3 py-4">
                  <div className="w-max rounded bg-white px-2 py-2">
                    <TabLine measures={guitarTab.measures} showTimeSignature />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-stone-500">
                  {guitarTab.positions.map((pos, i) => (
                    <span key={`${pos.string}-${pos.fret}-${i}`} className="rounded-full bg-stone-100 px-2 py-1">
                      #{i + 1} {pos.string}弦{pos.fret}品
                      {pos.correctedMidi !== pos.midi ? ` · 八度修正` : ''}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {pipeline?.chords && (
              <section className="bg-white border border-stone-200 rounded-xl p-5">
                <div className="text-xs text-stone-400 mb-3">高手判断</div>
                <div className="text-sm text-stone-700 mb-3">
                  匹配：<span className="font-medium text-rose-600">{pipeline.chords.matchedTemplate}</span>
                </div>
                <div className="grid gap-2">
                  {pipeline.chords.progression.map((bar, i) => (
                    <div key={i} className="flex gap-3 text-sm">
                      <span className="w-14 shrink-0 font-mono font-semibold text-rose-600">{bar.chord}</span>
                      <span className="text-stone-500">{bar.reason}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {draftBars.length > 0 && (
              <section className="bg-white border border-stone-200 rounded-xl p-5">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <div className="text-xs text-stone-400">吉他简谱草稿</div>
                    <div className="text-[11px] text-stone-400 mt-1">
                      按当前调性把旋律分组，并给出可弹和弦初稿
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] rounded-full bg-stone-100 px-2 py-1 text-stone-500">
                    4/4
                  </span>
                </div>
                <div className="space-y-3">
                  {draftBars.map((bar, i) => (
                    <div key={i} className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-3">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="font-mono text-lg font-semibold text-rose-600">{bar.chord}</span>
                        <span className="text-[11px] text-stone-400">第 {i + 1} 小节</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-2 text-2xl text-stone-900">
                        {bar.notes.map((s, j) => (
                          <SolfegeToken key={j} token={s.token} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {notes.length > 0 && (
              <section className="bg-white border border-rose-100 rounded-xl p-5">
                <div className="text-xs text-stone-400 mb-3">音高摘要</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {notes.map((note, i) => {
                    const pitch = notePitchDetails[i]
                    return (
                      <div key={i} className="rounded-lg bg-rose-50 px-3 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-mono text-lg font-semibold text-rose-700">
                            {i + 1}. {midiToName(note.midi)}
                          </span>
                          <span className="font-mono text-sm text-stone-600">
                            {pitch ? `${pitch.frequencyHz.toFixed(1)} Hz` : '-'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-3 text-xs text-stone-500">
                          <span>{solfege[i] ? `简谱 ${solfege[i].token}` : '简谱 -'}</span>
                          <span>
                            {pitch ? `${pitch.cents >= 0 ? '+' : ''}${pitch.cents.toFixed(0)} cents` : 'cents -'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {notes.length > 0 && (
              <section className="bg-white border border-stone-200 rounded-xl p-5">
                <div className="text-xs text-stone-400 mb-3">音符明细</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-stone-400 text-[11px]">
                      <tr>
                        <th className="text-left font-normal py-1 pr-3">#</th>
                        <th className="text-left font-normal py-1 pr-3">音名</th>
                        <th className="text-left font-normal py-1 pr-3">MIDI</th>
                        <th className="text-left font-normal py-1 pr-3">Hz</th>
                        <th className="text-left font-normal py-1 pr-3">cents</th>
                        <th className="text-left font-normal py-1 pr-3">简谱</th>
                        <th className="text-left font-normal py-1 pr-3">起始</th>
                        <th className="text-left font-normal py-1 pr-3">时长</th>
                        <th className="text-left font-normal py-1">置信</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {notes.map((n, i) => (
                        <tr key={i} className="border-t border-stone-100">
                          <td className="py-1.5 pr-3 text-stone-400">{i + 1}</td>
                          <td className="py-1.5 pr-3 text-stone-800">{midiToName(n.midi)}</td>
                          <td className="py-1.5 pr-3 text-stone-500">{n.midi}</td>
                          <td className="py-1.5 pr-3 text-stone-500">
                            {notePitchDetails[i]?.frequencyHz.toFixed(1) ?? '-'}
                          </td>
                          <td className="py-1.5 pr-3 text-stone-500">
                            {notePitchDetails[i] ? `${notePitchDetails[i].cents >= 0 ? '+' : ''}${notePitchDetails[i].cents.toFixed(0)}` : '-'}
                          </td>
                          <td className="py-1.5 pr-3 text-rose-700">
                            {solfege[i] && <SolfegeToken token={solfege[i].token} />}
                          </td>
                          <td className="py-1.5 pr-3 text-stone-500">{n.startTime.toFixed(2)}s</td>
                          <td className="py-1.5 pr-3 text-stone-500">{n.duration.toFixed(2)}s</td>
                          <td className="py-1.5 text-stone-400">{(n.confidence * 100).toFixed(0)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 录音状态总览 —— 始终显示，让用户知道发生了什么 */}
            <section className="bg-white border border-stone-200 rounded-xl p-5 text-sm">
              {samples.length === 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-amber-700">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-500" />
                    <strong>没有听到任何声音</strong>
                  </div>
                  <ul className="text-stone-500 text-xs list-disc pl-5 space-y-0.5">
                    <li>检查浏览器是否被授予麦克风权限</li>
                    <li>检查系统/外接麦克风是否选对、音量足够</li>
                    <li>哼唱声音过小也会被静音阈值过滤，请大声一点</li>
                    <li>录音总时长 {recordedDuration.toFixed(1)}s</li>
                  </ul>
                </div>
              ) : notes.length === 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-amber-700">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-500" />
                    <strong>采到 {samples.length} 个音高样本，但没识别出稳定音符</strong>
                  </div>
                  <ul className="text-stone-500 text-xs list-disc pl-5 space-y-0.5">
                    <li>每个音请稳定哼唱至少 0.2 秒，再换下一个</li>
                    <li>避免说话/吹气/咳嗽，纯哼唱单音效果最好</li>
                    <li>录音总时长 {recordedDuration.toFixed(1)}s</li>
                  </ul>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-emerald-700">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
                  采到 <strong className="mx-1">{samples.length}</strong> 个样本，
                  识别出 <strong className="mx-1">{notes.length}</strong> 个音符，
                  时长 <strong className="mx-1">{recordedDuration.toFixed(1)}s</strong>
                </div>
              )}
            </section>

          </>
        )}

        {/* 使用提示 */}
        {showPitchResults && (
        <section className="text-xs text-stone-400 leading-relaxed px-2">
          <p className="mb-1">
            <strong className="text-stone-600">吉他高手扒歌流程</strong> · 当前结果只使用本次录音/演示音高生成：
          </p>
          <ol className="list-decimal pl-5 space-y-0.5">
            <li>浏览器实时检测旋律频率，得到音高样本</li>
            <li>算法把连续频率合并成离散音符</li>
            <li>用 Krumhansl 调性模板推断主音和调式</li>
            <li>每个音相对主音换算成简谱 1-7</li>
            <li>根据旋律分组和常见进行生成吉他简谱草稿</li>
          </ol>
        </section>
        )}
      </div>
    </main>
  )
}

/* ====================================================
 * 演示数据：合成的 PitchSample 序列
 * ==================================================== */
function generateDemoSamples(preset: 'cMajor' | 'pentatonic'): PitchSample[] {
  // 每段旋律：[midi, durationSec][]
  const melody: [number, number][] =
    preset === 'cMajor'
      // C 大调音阶 do-re-mi-fa-sol-la-si-do
      ? [[60, 0.5], [62, 0.5], [64, 0.5], [65, 0.5], [67, 0.5], [69, 0.5], [71, 0.5], [72, 0.5]]
      // 通用 G 大调五声音阶短句：1 2 3 5 6 5 3 2 1
      : [
          [67, 0.45], [69, 0.45], [71, 0.45], [74, 0.45], [76, 0.45],
          [74, 0.45], [71, 0.45], [69, 0.45], [67, 0.55],
        ]

  const samples: PitchSample[] = []
  let t = 0
  const fps = 60
  for (const [midi, dur] of melody) {
    const f = 440 * Math.pow(2, (midi - 69) / 12)
    const n = Math.round(dur * fps)
    for (let i = 0; i < n; i++) {
      // 加少量抖动，模拟真实哼唱
      const jitter = (Math.random() - 0.5) * 0.1
      samples.push({
        time: t,
        frequency: f * Math.pow(2, jitter / 12),
        midi: midi + jitter,
        clarity: 0.95,
        rms: 0.1,
      })
      t += 1 / fps
    }
    // 音符之间留 50ms 间隙（无声）
    t += 0.05
  }
  return samples
}

function buildPipelineResultFromNotes(notes: Note[]): TranscriptionPipelineResult {
  const key = detectKey(notes)
  const solfege = key ? notesToSolfege(notes, key) : []
  const chords = suggestChords(notes, key)
  return {
    notes,
    key,
    solfege,
    chords,
    explanation: [
      `吉他单音后处理识别到 ${notes.length} 个拨弦事件`,
      key ? `定调为 ${key.key}${key.mode === 'minor' ? 'm' : ''}` : '未能定调',
      solfege.length > 0 ? `简谱为 ${solfege.map(s => s.token).join(' ')}` : '没有可用简谱',
      '已按吉他单音片段做拨弦事件分组和八度修正',
    ],
  }
}

function PitchTracePanel({ trace, sourceLabel }: { trace: PitchTrace; sourceLabel: string }) {
  const yTicks = buildPitchTicks(trace.minMidi, trace.maxMidi)
  const polylineSegments = trace.segments
    .filter(segment => segment.length > 1)
    .map(segment => segment.map(point => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '))

  return (
    <section className="bg-white border border-stone-200 rounded-xl p-5">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs text-stone-400">音高轨迹</div>
          <div className="mt-1 text-[11px] leading-5 text-stone-400">
            横轴是时间，竖轴是检测到的音高；玫红色块是最终合并出的音符。
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-stone-100 px-2 py-1 text-[11px] text-stone-500">
          {trace.sampleCount} samples
        </span>
      </div>

      <div className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-stone-400">
          <span>{sourceLabel}</span>
          <span>{trace.duration.toFixed(1)}s</span>
        </div>
        <div className="relative h-56 overflow-hidden rounded-md bg-white">
          {yTicks.map(tick => (
            <div
              key={tick.midi}
              className="absolute left-0 right-0 border-t border-stone-100"
              style={{ top: `${tick.y}%` }}
            >
              <span className="absolute left-2 -translate-y-1/2 bg-white pr-1 text-[10px] text-stone-400">
                {tick.label}
              </span>
            </div>
          ))}

          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            role="img"
            aria-label="音高随时间变化的轨迹图"
          >
            {trace.noteBlocks.map((block, index) => (
              <rect
                key={`${block.midi}-${index}`}
                x={block.x}
                y={Math.max(0, block.y - 4)}
                width={block.width}
                height={8}
                rx={1.5}
                fill="rgba(225, 29, 72, 0.18)"
                stroke="rgba(225, 29, 72, 0.5)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {polylineSegments.map((points, index) => (
              <polyline
                key={index}
                points={points}
                fill="none"
                stroke="rgb(15, 118, 110)"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {trace.points.map((point, index) => (
              <circle
                key={`${point.time}-${index}`}
                cx={point.x}
                cy={point.y}
                r={0.7}
                fill={point.clarity >= 0.85 ? 'rgb(15, 118, 110)' : 'rgb(245, 158, 11)'}
                opacity={Math.max(0.25, Math.min(1, point.clarity))}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {trace.noteBlocks.map((block, index) => (
            <span
              key={`${block.label}-${index}`}
              className="absolute -translate-x-1/2 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm"
              style={{
                left: `${Math.min(96, Math.max(4, block.x + block.width / 2))}%`,
                top: `${Math.min(92, Math.max(4, block.y - 11))}%`,
              }}
            >
              {block.label}
            </span>
          ))}

          {trace.points.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs leading-5 text-stone-400">
              没有可画的稳定音高样本。通常是声音太轻、背景噪声太多，或当前输入不是单音。
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-stone-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-teal-700" />
            高置信音高
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            低置信音高
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-4 rounded-sm border border-rose-300 bg-rose-100" />
            识别音符段
          </span>
        </div>
      </div>
    </section>
  )
}

function summarizeDetectedPitch(samples: PitchSample[], note: Note) {
  const pitchSamples = samples.filter(sample => sample.source !== 'guitar-onset')
  const noteSamples = pitchSamples.filter(sample =>
    sample.time >= note.startTime &&
    sample.time <= note.startTime + note.duration
  )
  const usable = noteSamples.length > 0 ? noteSamples : pitchSamples
  const totalWeight = usable.reduce((sum, sample) => sum + Math.max(sample.rms, 0.0001), 0)
  const frequencyHz =
    usable.reduce((sum, sample) => sum + sample.frequency * Math.max(sample.rms, 0.0001), 0) /
    Math.max(totalWeight, 0.0001)
  const correctedFrequencyHz = midiToFrequency(note.midi)
  const cents = 1200 * Math.log2(frequencyHz / correctedFrequencyHz)
  return { frequencyHz: correctedFrequencyHz, rawFrequencyHz: frequencyHz, cents }
}

async function reportFixtureAnalysis(
  fixture: AudioFixture,
  samples: PitchSample[],
  result: TranscriptionPipelineResult
) {
  const rows = result.notes.map((note, i) => {
    const pitch = summarizeDetectedPitch(samples, note)
    const solfege = result.key ? notesToSolfege([note], result.key)[0]?.token : ''
    return {
      index: i + 1,
      note: midiToName(note.midi),
      midi: note.midi,
      frequencyHz: Number(pitch.frequencyHz.toFixed(2)),
      cents: Number(pitch.cents.toFixed(1)),
      solfege,
      startTime: Number(note.startTime.toFixed(3)),
      duration: Number(note.duration.toFixed(3)),
      confidence: Number(note.confidence.toFixed(3)),
    }
  })

  const payload = {
    fixture,
    sampleCount: samples.length,
    noteCount: result.notes.length,
    key: result.key ? `${result.key.key}${result.key.mode === 'minor' ? 'm' : ''}` : null,
    notes: rows,
    samples: samples.filter(sample => sample.source !== 'guitar-onset').map(sample => ({
      time: Number(sample.time.toFixed(3)),
      midi: Number(sample.midi.toFixed(2)),
      note: midiToName(sample.midi),
      frequencyHz: Number(sample.frequency.toFixed(2)),
      clarity: Number(sample.clarity.toFixed(3)),
      rms: Number(sample.rms.toFixed(5)),
    })),
    onsets: samples.filter(sample => sample.source === 'guitar-onset').map(sample => ({
      time: Number(sample.time.toFixed(3)),
      note: midiToName(sample.midi),
      midi: Number(sample.midi.toFixed(2)),
      candidates: sample.candidates?.slice(0, 6).map(candidate => ({
        note: midiToName(candidate.midi),
        midi: candidate.midi,
        confidence: Number(candidate.confidence.toFixed(3)),
      })),
    })),
  }
  console.info('fixture-analysis', payload)
  ;(window as any).__fixtureAnalysis = payload
  try {
    await fetch('/fixtures/analysis', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {}
}

function midiToFrequency(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

function buildPitchTicks(minMidi: number, maxMidi: number) {
  const ticks: Array<{ midi: number; label: string; y: number }> = []
  const low = Math.ceil(minMidi / 2) * 2
  for (let midi = low; midi <= maxMidi; midi += 2) {
    ticks.push({
      midi,
      label: midiToName(midi),
      y: 100 - ((midi - minMidi) / Math.max(1, maxMidi - minMidi)) * 100,
    })
  }
  return ticks
}
