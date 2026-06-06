/**
 * 单个 TAB 事件——发生在某个细分槽位 (sub) 上。
 * sub 单位 = 1/8 拍 (八分音符)。一个 4/4 小节 = 8 sub。
 *
 * 两种类型：
 *  - pluck: 指弹某弦某品（string 1 = 最高音 e 弦, 6 = 最低音 E 弦, fret 0 = 空弦）
 *  - strum: 整体扫弦，方向 d=向下、u=向上；accent 为重拍加粗
 */
export type TabEvent =
  | { sub: number; type: 'pluck'; string: number; fret: number }
  | { sub: number; type: 'strum'; dir: 'd' | 'u'; accent?: boolean; frets?: [number, number, number, number, number, number] }

/**
 * 一个"乐句"：一个和弦 + 它下面要唱的歌词 + 右手 TAB 序列 + 简谱旋律。
 * 一个 phrase 默认 = 1 小节 = 4 拍 = 8 sub。
 */
export interface Phrase {
  chord: string
  /** 占多少拍，默认 4（一小节） */
  beats?: number
  /** 细分单位：每小节 sub 数，默认 8（八分音符精度）。设为 16 则可写十六分。 */
  subs?: number
  /** 右手击弦/扫弦序列 */
  tab?: TabEvent[]
  /** 歌词（按字均匀对齐） */
  lyrics?: string
  /**
   * 简谱旋律 token 序列，长度 = subs。空 / "-" / "." 表示该 sub 不出新音。
   * - "1"~"7" 七声音阶；可加点 ".3"=低音3、"3."=高音3
   */
  melody?: string
}

/**
 * 一段歌的演奏类型 —— 决定 TAB 视觉风格
 *  - strum: 扫弦（默认）—— 显示 ↓↑ 箭头
 *  - pick:  指弹 —— 显示 × 在特定弦上
 */
export type SectionStyle = 'strum' | 'pick'

/**
 * 一段歌（主歌/副歌/桥段）。
 * lines 是二维数组：每个内层数组 = 一行（通常 4 个乐句）。
 */
export interface Section {
  name: string
  /** 演奏类型，默认 strum */
  style?: SectionStyle
  /** 谱面显示方式：tab 适合前奏/间奏，lyric 适合主歌/导歌/副歌 */
  layout?: 'tab' | 'lyric'
  lines: Phrase[][]
}

export interface Song {
  id: string
  title: string
  artist: string
  originalKey: string
  bpm: number
  timeSignature: [number, number]
  sections: Section[]
  referenceUrl?: string
}

export interface SimplifiedSong extends Song {
  capo: number
  difficulty: 1 | 2 | 3
}
