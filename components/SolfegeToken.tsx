import type { CSSProperties } from 'react'

/**
 * 简谱 token 渲染器
 *
 * Token 语法：
 *   - 数字 1-7
 *   - 后缀 ' = 高一个八度（' 数 = 八度数）  例: 5' / 5''
 *   - 后缀 , = 低一个八度（, 数 = 八度数）  例: 5, / 5,,
 *   - 前缀 # = 升半音；前缀 b = 降半音
 *
 * 视觉：
 *   高八度点画在数字上方；低八度点画在数字下方；多个八度叠点。
 *   #/b 显示在数字左侧（音乐惯例）。
 */
export interface SolfegeTokenProps {
  token: string
  className?: string
  style?: CSSProperties
}

interface Parsed {
  accidental: '' | '#' | 'b'
  digit: string
  octaveUp: number
  octaveDown: number
}

export function parseSolfege(raw: string): Parsed | null {
  if (!raw) return null
  const m = raw.match(/^(#|b)?([1-7])('+|,+)?$/)
  if (!m) return null
  const accidental = (m[1] ?? '') as '' | '#' | 'b'
  const digit = m[2]
  const suffix = m[3] ?? ''
  const octaveUp = suffix.startsWith("'") ? suffix.length : 0
  const octaveDown = suffix.startsWith(',') ? suffix.length : 0
  return { accidental, digit, octaveUp, octaveDown }
}

export function SolfegeToken({ token, className, style }: SolfegeTokenProps) {
  const parsed = parseSolfege(token)
  if (!parsed) return <span className={className} style={style}>{token}</span>
  const { accidental, digit, octaveUp, octaveDown } = parsed

  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        lineHeight: 1,
        ...style,
      }}
    >
      {accidental && (
        <span style={{ fontSize: '0.75em', marginRight: 1 }}>{accidental}</span>
      )}
      <span style={{ position: 'relative' }}>
        {/* 高八度点 */}
        {octaveUp > 0 && (
          <span
            style={{
              position: 'absolute',
              left: '50%',
              top: -5,
              transform: 'translateX(-50%)',
              display: 'flex',
              gap: 1,
              lineHeight: 0,
            }}
          >
            {Array.from({ length: octaveUp }).map((_, i) => (
              <span
                key={i}
                style={{
                  width: 3,
                  height: 3,
                  background: 'currentColor',
                  borderRadius: '50%',
                }}
              />
            ))}
          </span>
        )}
        {digit}
        {/* 低八度点 */}
        {octaveDown > 0 && (
          <span
            style={{
              position: 'absolute',
              left: '50%',
              bottom: -5,
              transform: 'translateX(-50%)',
              display: 'flex',
              gap: 1,
              lineHeight: 0,
            }}
          >
            {Array.from({ length: octaveDown }).map((_, i) => (
              <span
                key={i}
                style={{
                  width: 3,
                  height: 3,
                  background: 'currentColor',
                  borderRadius: '50%',
                }}
              />
            ))}
          </span>
        )}
      </span>
    </span>
  )
}
