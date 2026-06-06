import type { TabEvent } from '@/lib/types'

/**
 * 真实六线谱 —— SVG 自绘。
 *
 *  - pluck 事件: 在对应弦的 sub 位置写 fret 数字，覆盖弦。
 *  - strum 事件: 画一根从最高弦到最低弦的竖直箭头 (↓ 或 ↑)，accent 加粗。
 *
 * 输入 measures: 每小节是一个 phrase 的 tab + subs；x 坐标按 sub 全局均匀分布。
 */
export interface TabMeasure {
  /** 该小节的 sub 数（默认 8 = 八分音符精度） */
  subs: number
  /** 该小节内的 TAB 事件 */
  events: TabEvent[]
}

interface Props {
  measures: TabMeasure[]
  /** 是否在第一小节左侧渲染拍号 */
  showTimeSignature?: boolean
  /** 起始小节号（左上角小数字），默认不显示 */
  startBarNumber?: number
}

const STRING_COUNT = 6
const STRING_GAP = 11   // 弦间距
const TOP_PAD = 18      // 上方留给扫弦箭头/小节号
const BOTTOM_PAD = 8
const SIDE_PAD = 6
const MIN_SUB_W = 18    // 每个 sub 的最小像素宽，接近移动端谱面密度

export function TabLine({
  measures,
  showTimeSignature = false,
  startBarNumber,
}: Props) {
  const totalSubs = measures.reduce((acc, m) => acc + m.subs, 0)
  const innerW = totalSubs * MIN_SUB_W
  const width = SIDE_PAD * 2 + innerW + (showTimeSignature ? 18 : 0)
  const stringsTop = TOP_PAD
  const stringsBottom = stringsTop + (STRING_COUNT - 1) * STRING_GAP
  const height = stringsBottom + BOTTOM_PAD

  // 计算每根弦的 y 坐标（string 1 = 最高音 e 在最上 → 视觉上 string 1 在上）
  const stringY = (n: number) => stringsTop + (n - 1) * STRING_GAP

  // 计算 sub 全局序号 → x 坐标
  const subToX = (globalSub: number) => {
    const tsOffset = showTimeSignature ? 18 : 0
    return SIDE_PAD + tsOffset + (globalSub + 0.5) * MIN_SUB_W
  }

  // 累计 sub 偏移，用于把每小节的事件转成全局 sub
  let cursor = 0
  const measureBoundaries: number[] = [] // 每个小节起点的全局 sub 索引

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block select-none"
      role="img"
      aria-label="六线谱"
    >
      {/* 6 根弦（从 string 1 高音 → string 6 低音） */}
      {Array.from({ length: STRING_COUNT }).map((_, i) => (
        <line
          key={i}
          x1={SIDE_PAD}
          x2={width - SIDE_PAD}
          y1={stringY(i + 1)}
          y2={stringY(i + 1)}
          stroke="#a8a29e"
          strokeWidth={1}
        />
      ))}

      {/* 首尾边界 */}
      <line x1={SIDE_PAD} x2={SIDE_PAD} y1={stringY(1)} y2={stringY(6)} stroke="#78716c" strokeWidth={1.2} />
      <line
        x1={width - SIDE_PAD}
        x2={width - SIDE_PAD}
        y1={stringY(1)}
        y2={stringY(6)}
        stroke="#78716c"
        strokeWidth={1.2}
      />

      {/* 拍号 */}
      {showTimeSignature && (
        <>
          <text x={SIDE_PAD + 4} y={stringY(2) + 4} fontSize={12} fontWeight={700} fill="#44403c">
            4
          </text>
          <text x={SIDE_PAD + 4} y={stringY(5) + 4} fontSize={12} fontWeight={700} fill="#44403c">
            4
          </text>
        </>
      )}

      {/* 起始小节号 */}
      {startBarNumber != null && (
        <text x={SIDE_PAD + (showTimeSignature ? 18 : 0)} y={11} fontSize={10} fill="#a8a29e">
          {startBarNumber}
        </text>
      )}

      {/* 小节竖线（每个 measure 之间） */}
      {measures.map((m, i) => {
        cursor += m.subs
        if (i === measures.length - 1) return null
        measureBoundaries.push(cursor)
        const x = subToX(cursor) - MIN_SUB_W / 2
        return (
          <line
            key={`bar-${i}`}
            x1={x}
            x2={x}
            y1={stringY(1)}
            y2={stringY(6)}
            stroke="#a8a29e"
            strokeWidth={1}
          />
        )
      })}

      {/* 渲染各小节事件 */}
      {(() => {
        let offset = 0
        const nodes: JSX.Element[] = []
        measures.forEach((m, mi) => {
          m.events.forEach((ev, ei) => {
            const gx = subToX(offset + ev.sub)
            if (ev.type === 'pluck') {
              const y = stringY(ev.string)
              // 用底色矩形遮盖弦再写数字
              nodes.push(
                <g key={`p-${mi}-${ei}`}>
                  <rect
                    x={gx - 6}
                    y={y - 6}
                    width={12}
                    height={12}
                    fill="#ffffff"
                  />
                  <text
                    x={gx}
                    y={y + 4}
                    fontSize={11}
                    fontWeight={600}
                    textAnchor="middle"
                    fill="#1c1917"
                    fontFamily="ui-monospace, Menlo, Consolas, monospace"
                  >
                    {ev.fret}
                  </text>
                </g>
              )
            } else {
              const isDown = ev.dir === 'd'
              const headTop = stringY(1) - 6
              const headBottom = stringY(6) + 6
              const x = gx
              const stroke = ev.accent ? '#1c1917' : '#a8a29e'
              const sw = ev.accent ? 1.6 : 1
              const fretNodes = ev.frets
                ? ev.frets.flatMap((fret, fretIdx) => {
                    if (fret < 0) return []
                    const guitarString = 6 - fretIdx
                    const y = stringY(guitarString)
                    return (
                      <text
                        key={`sx-${mi}-${ei}-${fretIdx}`}
                        x={gx}
                        y={y + 4}
                        fontSize={11}
                        fontWeight={500}
                        textAnchor="middle"
                        fill="#1c1917"
                        fontFamily="ui-monospace, Menlo, Consolas, monospace"
                      >
                        ×
                      </text>
                    )
                  })
                : null
              // 主竖线
              nodes.push(
                <g key={`s-${mi}-${ei}`}>
                  <line
                    x1={x}
                    y1={headTop}
                    x2={x}
                    y2={headBottom}
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeLinecap="round"
                  />
                  {/* 箭头头部：down → 在底端；up → 在顶端 */}
                  {isDown ? (
                    <polyline
                      points={`${x - 3},${headBottom - 4} ${x},${headBottom} ${x + 3},${headBottom - 4}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={sw}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <polyline
                      points={`${x - 3},${headTop + 4} ${x},${headTop} ${x + 3},${headTop + 4}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={sw}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {fretNodes}
                </g>
              )
            }
          })
          offset += m.subs
        })
        return nodes
      })()}
    </svg>
  )
}
