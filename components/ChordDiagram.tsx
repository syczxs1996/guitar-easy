'use client'

import { useEffect, useRef } from 'react'
import { OPEN_CHORDS } from '@/lib/music/chords'

interface Props {
  chord: string
  /** 像素尺寸 */
  size?: number
}

/**
 * 用 svguitar 渲染单个和弦的指法框图。
 * frets 数组：[string6(low E), string5, ..., string1(high E)]
 * svguitar 期望的 fingers 格式：[string, fret]，string 1=high E（与 alphatab 一致）。
 */
export function ChordDiagram({ chord, size = 90 }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!ref.current) return
    const shape = OPEN_CHORDS[chord]
    if (!shape) return

    let chart: any = null
    let disposed = false

    ;(async () => {
      const { SVGuitarChord } = await import('svguitar')
      if (disposed || !ref.current) return
      ref.current.innerHTML = ''

      // 转换：shape.frets[0]=低E；svguitar 的 finger string 1 是高音 e。
      const fingers: [number, number | 'x'][] = []
      for (let i = 0; i < 6; i++) {
        const fret = shape.frets[i]
        const guitarString = 6 - i
        if (fret < 0) {
          fingers.push([guitarString, 'x'])
        } else if (fret === 0) {
          // 开放弦：什么也不画或画 'o'，svguitar 用 [string, 0]
          fingers.push([guitarString, 0])
        } else {
          fingers.push([guitarString, fret])
        }
      }

      chart = new SVGuitarChord(ref.current)
      chart
        .configure({
          strings: 6,
          frets: 4,
          // 标题由外部组件渲染，这里关闭以避免 DOM/可访问性双标签
          title: '',
          fontFamily: 'inherit',
          color: '#1c1917',
          backgroundColor: 'transparent',
          fingerSize: 0.7,
          fretSize: 1.1,
        })
        .chord({
          fingers,
          barres: [],
        })
        .draw()
    })()

    return () => {
      disposed = true
      try {
        chart?.remove?.()
      } catch {}
      if (ref.current) ref.current.innerHTML = ''
    }
  }, [chord])

  return (
    <div
      ref={ref}
      style={{ width: size, height: size + 10 }}
      className="inline-block"
      aria-label={`和弦 ${chord} 指法图`}
    />
  )
}
