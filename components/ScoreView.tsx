'use client'

import { useMemo, useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import type { Song, SimplifiedSong, Phrase, TabEvent } from '@/lib/types'
import { simplify } from '@/lib/simplify'
import { transposeChord, NOTES as NOTES_RO } from '@/lib/music/notes'
import { ChordDiagram } from './ChordDiagram'
import { TabLine } from './TabLine'
import { SolfegeToken } from './SolfegeToken'

const NOTES: string[] = NOTES_RO as unknown as string[]
const SUB_W = 18

/* ------------------------------------------------------------------
 * ScoreView —— 谱面主体（client）
 *  - 顶部支持 选调 / 显示 capo / 拍速
 *  - 主歌副歌（strum）→ 简化布局：和弦贴在歌词上方，无六线谱
 *  - 前奏（pick）→ 保留六线谱
 *  - 顶部独立"节奏型"卡片，演示一次扫弦
 * ------------------------------------------------------------------ */
export function ScoreView({ song }: { song: Song }) {
  const [targetKey, setTargetKey] = useState<string>(song.originalKey)

  // 把歌曲所有 chord 做整体移调（targetKey - originalKey 半音）
  const modifiedSong: Song = useMemo(() => {
    const offset =
      (NOTES.indexOf(normalize(targetKey)) - NOTES.indexOf(normalize(song.originalKey)) + 1200) % 12
    if (offset === 0) return song
    // 仅平移和弦根音 —— 用于 simplify 推算 capo 与 shape；
    // pluck.fret 保持不变（指法/品位由 capo 补足，物理按法不变）
    const sections = song.sections.map(s => ({
      ...s,
      lines: s.lines.map(line =>
        line.map(p => ({
          ...p,
          chord: transposeChord(p.chord, offset),
        }))
      ),
    }))
    return { ...song, sections, originalKey: targetKey }
  }, [song, targetKey])

  const simplified: SimplifiedSong = useMemo(() => simplify(modifiedSong), [modifiedSong])
  return (
    <main className="min-h-screen bg-white pb-40 text-stone-950">
      {/* 顶部标题栏 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur">
        <div className="max-w-3xl mx-auto px-5 h-24 flex items-center">
          <Link href="/" aria-label="返回" className="w-8 text-stone-600 text-2xl leading-none">
            ‹
          </Link>
          <div className="flex-1 text-center">
            <div className="text-lg font-medium text-stone-900 leading-tight">{song.title}</div>
            <div className="text-sm text-stone-400 leading-tight mt-1">{song.artist}</div>
          </div>
          <div className="w-8 text-right text-stone-400 text-xl leading-none">⋮</div>
        </div>
      </header>

      {/* 元数据条 · 调 / 变调夹 / 拍速 */}
      <div className="bg-white">
        <div className="relative max-w-3xl mx-auto px-4 pt-1 pb-7">
          <div className="flex items-start gap-5 pr-28">
            <KeySelector value={targetKey} onChange={setTargetKey} />
            <MetaItem value={simplified.capo === 0 ? '空' : `${simplified.capo}品`} label="变调夹" />
            <MetaItem value={`${song.bpm}`} label="拍速" />
          </div>
          <div className="absolute right-4 top-1 flex w-12 items-center justify-center gap-1 rounded-lg bg-stone-50 px-2 py-2 text-sm text-stone-700 shadow-sm min-[430px]:w-24">
            <span className="text-lg leading-none">♬</span>
            <span className="hidden whitespace-nowrap min-[430px]:inline">六线谱</span>
            <span className="text-stone-500">⌄</span>
          </div>
        </div>
      </div>

      {/* 段落主体 */}
      <div className="max-w-3xl mx-auto">
        {simplified.sections.map((section, idx) => {
          const isPick = (section.style ?? 'strum') === 'pick'
          const isTabLayout = (section.layout ?? (isPick ? 'tab' : 'lyric')) === 'tab'
          return (
            <section key={idx} id={`sec-${idx}`} className="scroll-mt-32 border-t border-stone-100">
              <div className="px-5 pt-5 pb-3 text-2xl font-medium text-stone-500 flex items-center gap-3">
                {section.name}
              </div>

              <div className={isTabLayout ? 'divide-y divide-stone-100' : 'space-y-5 px-5 pb-7'}>
                {section.lines.map((line, lineIdx) => (
                  <div key={lineIdx} className="px-2 py-4 overflow-x-auto no-scrollbar">
                    {isTabLayout ? (
                      <PickLine line={line} isFirstLine={lineIdx === 0} startBar={barStartFor(simplified, idx, lineIdx)} />
                    ) : (
                      <StrumScoreLine line={line} startBar={barStartFor(simplified, idx, lineIdx)} />
                    )}
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      {/* 底部段落跳转 chips */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-stone-200">
        <div className="max-w-3xl mx-auto px-0 py-0 grid grid-rows-2 overflow-hidden">
          <div className="grid grid-flow-col auto-cols-fr border-b border-stone-200 overflow-x-auto no-scrollbar">
            {simplified.sections.map((s, i) => (
              <a
                key={i}
                href={`#sec-${i}`}
                className="px-5 py-3 text-sm text-center text-stone-700 border-r border-stone-200 whitespace-nowrap"
              >
                {s.name}
              </a>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 px-4 py-3 text-stone-700">
            <ActionItem icon="▣" label="横屏" />
            <ActionItem icon="↗" label="分享" />
            <ActionItem icon="♡" label="收藏" />
            <button
              type="button"
              aria-label="播放"
              className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500 text-xl text-white shadow-lg sm:h-14 sm:w-14 sm:text-2xl"
            >
              ▶
            </button>
          </div>
        </div>
      </nav>
    </main>
  )
}

/* ====================================================
 * KeySelector —— 顶部 G调 下拉
 * ==================================================== */
function KeySelector({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex flex-col leading-tight text-left"
        aria-label="选择调"
      >
        <span className="flex items-center gap-0.5 text-[1.7rem] font-bold leading-none text-rose-600 sm:text-3xl">
          {value}调
          <span className="text-stone-700 text-2xl font-normal">›</span>
        </span>
        <span className="text-base text-stone-400 mt-2">指法</span>
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-2 w-32 max-h-72 overflow-y-auto bg-white border border-stone-200 rounded-lg shadow-lg z-40 py-1">
          {NOTES.map(k => (
            <button
              key={k}
              type="button"
              onClick={() => {
                onChange(k)
                setOpen(false)
              }}
              className={`w-full text-center px-3 py-1.5 text-sm transition-colors ${
                k === value
                  ? 'bg-rose-50 text-rose-600 font-semibold'
                  : 'hover:bg-stone-100 text-stone-700'
              }`}
            >
              {k}调
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MetaItem({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col leading-tight">
      <span className="flex items-center gap-0.5 text-[1.7rem] font-bold leading-none text-stone-800 sm:text-3xl">
        {value}
        <span className="text-stone-700 text-2xl font-normal">›</span>
      </span>
      <span className="text-base text-stone-400 mt-2">{label}</span>
    </div>
  )
}

/* ====================================================
 * RhythmCard —— 顶部节奏型示范，1 小节扫弦：下 _ 下↑ ↑下↑ _
 * ==================================================== */
function RhythmCard() {
  const events: TabEvent[] = [
    { type: 'strum', sub: 0, dir: 'd', accent: true },
    { type: 'strum', sub: 2, dir: 'd' },
    { type: 'strum', sub: 3, dir: 'u' },
    { type: 'strum', sub: 4, dir: 'u', accent: true },
    { type: 'strum', sub: 5, dir: 'd' },
    { type: 'strum', sub: 6, dir: 'u' },
  ]
  return (
    <div className="bg-white border-b border-stone-200">
      <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
        <div className="text-xs text-stone-500 shrink-0">
          <div className="font-semibold text-stone-700">节奏型</div>
          <div className="text-[11px] text-stone-400">扫弦循环 1 小节</div>
        </div>
        <div className="overflow-x-auto no-scrollbar">
          <TabLine measures={[{ subs: 8, events }]} showTimeSignature />
        </div>
      </div>
    </div>
  )
}

/* ====================================================
 * StrumLine —— 扫弦区域（主歌/副歌）
 *   只渲染 [和弦标注 + 歌词 + 简谱旋律]，不画六线谱。
 * ==================================================== */
function splitTokens(value?: string): string[] {
  return (value ?? '').trim().split(/\s+/).filter(Boolean)
}

function isPlaceholder(token: string): boolean {
  return token === '_' || token === '-' || token === '.' || token === '0'
}

/* ====================================================
 * PickLine —— 指弹区域（前奏）
 *   保留六线谱：和弦图 + TAB + 简谱
 * ==================================================== */
function PickLine({ line, isFirstLine, startBar }: { line: Phrase[]; isFirstLine: boolean; startBar?: number }) {
  const totalSubs = line.reduce((acc, p) => acc + (p.subs ?? 8), 0)
  const tsOffset = isFirstLine ? 18 : 0
  const innerWidth = 12 + tsOffset + totalSubs * SUB_W

  const phraseStarts: number[] = []
  let acc = 0
  for (const p of line) {
    phraseStarts.push(acc)
    acc += p.subs ?? 8
  }
  const subToX = (gs: number) => 6 + tsOffset + (gs + 0.5) * SUB_W

  return (
    <div className="relative" style={{ width: innerWidth, minWidth: innerWidth }}>
      {/* 和弦图 */}
      <div className="relative" style={{ height: 86 }}>
        {line.map((p, i) => {
          const prev = i > 0 ? line[i - 1].chord : null
          if (p.chord === prev) return null
          const x = subToX(phraseStarts[i])
          return (
            <div
              key={i}
              className="absolute top-0 flex flex-col items-center"
              style={{ left: x, transform: 'translateX(-50%)' }}
            >
              <div className="text-[12px] font-semibold text-rose-600 font-mono leading-tight mb-0.5">
                {p.chord}
              </div>
              <ChordDiagram chord={p.chord} size={44} />
            </div>
          )
        })}
      </div>

      <div className="my-1">
        <TabLine
          measures={line.map(p => ({ subs: p.subs ?? 8, events: p.tab ?? [] }))}
          showTimeSignature={isFirstLine}
          startBarNumber={startBar}
        />
      </div>

      {/* 简谱 */}
      {line.some(p => (p.melody ?? '').trim().length > 0) && (
        <div className="relative" style={{ height: 22 }}>
          {line.map((p, pi) => {
            const subs = p.subs ?? 8
            const tokens = (p.melody ?? '').trim().split(/\s+/)
            return Array.from({ length: subs }).map((_, s) => {
              const tok = tokens[s] ?? ''
              if (!tok || tok === '-' || tok === '.' || tok === '_') return null
              const gx = subToX(phraseStarts[pi] + s)
              return (
                <SolfegeToken
                  key={`m-${pi}-${s}`}
                  token={tok}
                  className="absolute text-[14px] font-mono text-rose-700"
                  style={{ left: gx, top: 4, transform: 'translateX(-50%)' }}
                />
              )
            })
          })}
        </div>
      )}
    </div>
  )
}

function StrumScoreLine({
  line,
  startBar,
}: {
  line: Phrase[]
  startBar?: number
}) {
  const totalSubs = line.reduce((acc, p) => acc + (p.subs ?? 8), 0)
  const innerWidth = 12 + totalSubs * SUB_W
  const phraseStarts: number[] = []
  let acc = 0
  for (const p of line) {
    phraseStarts.push(acc)
    acc += p.subs ?? 8
  }
  const subToX = (gs: number) => 6 + (gs + 0.5) * SUB_W

  return (
    <div className="relative" style={{ width: innerWidth, minWidth: innerWidth }}>
      <div className="relative" style={{ height: 92 }}>
        {line.map((p, i) => {
          const x = subToX(phraseStarts[i])
          return (
            <div
              key={i}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: x }}
            >
              <div className="text-[15px] font-medium leading-tight text-rose-500">{p.chord}</div>
              <ChordDiagram chord={p.chord} size={44} />
            </div>
          )
        })}
      </div>

      <TabLine
        measures={line.map(p => ({ subs: p.subs ?? 8, events: p.tab ?? [] }))}
        startBarNumber={startBar}
      />

      <div className="relative mt-4" style={{ height: 50 }}>
        {line.map((p, pi) => {
          const subs = p.subs ?? 8
          const lyrics = splitTokens(p.lyrics)
          const melody = splitTokens(p.melody)
          return Array.from({ length: subs }).map((_, s) => {
            const x = subToX(phraseStarts[pi] + s)
            const sol = melody[s] ?? ''
            const lyric = lyrics[s] ?? ''
            const hasSol = sol && !isPlaceholder(sol)
            const hasLyric = lyric && !isPlaceholder(lyric)
            if (!hasSol && !hasLyric) return null
            return (
              <div
                key={`${pi}-${s}`}
                className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-1 text-center"
                style={{ left: x, minWidth: 18 }}
              >
                <div className="h-5 text-[17px] leading-5 text-stone-900">
                  {hasSol ? <SolfegeToken token={sol} /> : null}
                </div>
                <div className="h-6 whitespace-nowrap text-[18px] leading-6 text-stone-900">
                  {hasLyric ? lyric : null}
                </div>
              </div>
            )
          })
        })}
      </div>
    </div>
  )
}

function ActionItem({ icon, label }: { icon: string; label: string }) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-1 text-sm">
      <span className="text-3xl leading-none text-stone-700">{icon}</span>
      <span>{label}</span>
    </span>
  )
}

function barStartFor(song: SimplifiedSong, sectionIdx: number, lineIdx: number): number {
  let bar = 1
  for (let s = 0; s < sectionIdx; s++) {
    for (const line of song.sections[s].lines) bar += line.length
  }
  for (let l = 0; l < lineIdx; l++) bar += song.sections[sectionIdx].lines[l].length
  return bar
}

/* ----------------- 工具 ----------------- */
function normalize(k: string) {
  const map: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' }
  return map[k] ?? k
}
function transposeKeyName(key: string, semitones: number): string {
  const i = NOTES.indexOf(normalize(key))
  if (i < 0) return key
  return NOTES[(i + semitones + 1200) % 12]
}
