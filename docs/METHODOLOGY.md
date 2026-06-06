# 扒谱方法论 · 易谱核心算法

> **使命**：把吉他高手扒谱的内功，拆解成机器可执行的五步算法。

---

## 道 · 项目定位

**"易谱"不是一个谱面查询工具，是一个扒谱引擎。**

- 用户哼唱 / 输入旋律 → 算法识别调、配和弦、降难度 → 输出可弹的吉他谱
- 不依赖任何外部谱源（有谱吗、UG、虫虫等）
- 数据流的源头是**人耳听到的旋律**，输出是**人手能弹的指法**

---

## 第一性原理 · 一个吉他高手的扒谱过程

参考资料：
- 吉他世界《扒吉他谱的基本方法》
- CSDN《想要快速扒谱？快来掌握这些小技巧吧！》
- 知乎《吉他扒歌经验分享》

提炼出**五步法**：

### 步骤一 · 定调 (Key Finding)

**人的方法**：
- 听歌曲结尾人声落在哪个音 → 那是主音 (do)
- 99% 的流行歌都"解决"到主音
- 主音落在 C → C 大调（或 a 小调）；落在 G → G 大调（或 e 小调）

**算法**：
- `lib/transcribe/keyDetection.ts`
- 输入：音符序列 [(pitch, duration), ...]
- 启发式：
  1. 取最后一个长音 → 候选主音 1
  2. 取最频繁/累计时长最长的音 → 候选主音 2
  3. Krumhansl 调性模板相关性匹配 → 仲裁
- 输出：`{ key: 'G', mode: 'major' | 'minor' }`

### 步骤二 · 选 Capo (Capo Selection)

**人的方法**：
- 让所有和弦都落在熟悉的开放把位（Em、Am、G、C、D、F、Dm 等）
- 容易弹 = 易学、易听悦耳

**算法**（已实现 `lib/simplify/pickKey.ts`）：
- 在 capo 0..7 中暴力搜索，每个 capo 评估和弦集合的"易弹分数"
- 最大化分数 = 最优 capo

### 步骤三 · 扒低音 (Bass Line)

**人的方法**：
- 重拍上的 bass = 和弦根音
- 低音变化慢，容易听
- 根音确定后，和弦的范围被锁定

**算法**：
- MVP 阶段：用户提供旋律，**bass 从旋律的"重拍主导音"反推**
- 进阶：音频输入时单独分析低频段（< 200Hz）

### 步骤四 · 扒和弦 (Chord Detection)

**人的方法**：
- 流行歌只用 7 个基本和弦（大调）：
  - **I**(大) - **ii**(小) - **iii**(小) - **IV**(大) - **V**(大) - **vi**(小) - vii°(减)
  - C 调对应：C, Dm, Em, F, G, Am, Bdim
- 常见进行：
  - **1-5-6-4**（最流行）：C-G-Am-F
  - **1-6-4-5**：C-Am-F-G
  - **6-4-1-5**（小调感）：Am-F-C-G
  - **卡农**（1-5-6-3-4-1-4-5）：C-G-Am-Em-F-C-F-G
  - 常见副歌（1-6-4-5）：C-Am-F-G，或按当前调整体移调

**算法**（`lib/transcribe/chordSuggestion.ts`）：
- 把旋律按拍号切小节
- 每小节的主导音（最长音 / 重拍音 / 落音）→ 候选根音池
  - 主导音是 1 → 候选 I, vi（含 do 的和弦）
  - 主导音是 3 → 候选 I, iii, vi
  - 主导音是 5 → 候选 I, iii, V
  - ...
- 用动态规划找最匹配某种"常见进行模板"的链
- 输出：`['G', 'Em', 'C', 'D', ...]`

### 步骤五 · 扒旋律转简谱 (Solfege Conversion)

**人的方法**：
- 已知主音（步骤一），用相对音感唱出每个音
- C 调中：do=C, re=D, mi=E, fa=F, sol=G, la=A, ti=B
- 高八度记为 1', 2', 3'...；低八度记为 1, 2, 3,...

**算法**（`lib/transcribe/solfege.ts`）：
- 输入：MIDI 音符序列 + 主音
- 计算每个 note 相对主音的半音差 (mod 12)
- 大调音阶映射：0→1, 2→2, 4→3, 5→4, 7→5, 9→6, 11→7
- 八度：(midiNote - keyMidi) / 12 决定上点/下点数量

---

## 数据形式（约定）

### 简谱 token 语法

```
<digit><octave?>
digit:    1 | 2 | 3 | 4 | 5 | 6 | 7
octave:   ' (高八度) | '' (高两个) | , (低八度) | ,, (低两个)
sharp/flat: #5 | b3 (变化音)

例：
  3'  = 高音 mi
  5,  = 低音 sol
  #4  = 升 fa
```

### 一首歌的最小数据

```ts
type RawSong = {
  title: string
  artist: string
  key: string                   // 主音名 (C/G/D/...)
  mode: 'major' | 'minor'
  bpm: number
  timeSignature: [4, 4]
  // 段落的"原始素材"：旋律 + 歌词，分小节
  sections: {
    name: string                // 前奏 / 主歌 / 副歌
    bars: {
      melody: string            // 简谱 token，空格分隔
      lyrics?: string           // 歌词 token，与 melody 对齐
    }[]
  }[]
}
```

**算法管道**：

```
RecordedNotes (本次录音/演示得到的音符)
  ↓ chordSuggestion
DraftWithChords (+ 分组简谱与候选和弦)
  ↓ simplify
SimplifiedDraft (+ capo + 开放和弦建议)
  ↓ /transcribe
界面渲染草稿
```

---

## 当前进度

| 模块 | 状态 |
|---|---|
| `chord library` 开放和弦 | ✅ |
| `simplify` capo 选择 + 横按替代 | ✅ |
| `ScoreView` 谱面渲染 | ✅ |
| `KeySelector` 选调切 capo | ✅ |
| `transcribe/solfege` 简谱解析（含八度） | ⏳ |
| `transcribe/chordSuggestion` 配和弦 | ⏳ |
| `transcribe/keyDetection` 定调 | ⏳ |
| `audio/pitchDetection` 音频输入 | 🔮 未来 |

---

## 项目演进路线

**Phase 1**：文本输入版（当前）
- 用户手输简谱字符串 + 调 + 拍号
- 算法配和弦 + 选 capo + 渲染
- 验证扒谱五步法的"步骤 4-5"可机器化

**Phase 2**：键盘哼唱
- 浏览器键盘按 1-7 模拟唱
- 实时记录时长 → 自动量化为节拍
- 验证"步骤 1-3 + 5"

**Phase 3**：麦克风录音
- Web Audio + YIN/Crepe pitch detection
- 真正"哼一段就扒出谱"
- 完成扒谱五步法的全自动化

---

## 道 · 设计原则

1. **不假装会扒谱** —— 没有音频输入前，明确告诉用户"需要哼或输入"
2. **测试素材不作为谱源** —— `tests/fixtures/audio` 是输入音频，`tests/fixtures/expected-output` 是验收截图；算法不能读取预制谱面来冒充扒歌结果
3. **算法可解释** —— 配和弦时输出"为什么选这个"（哪个进行模板匹配，主导音是什么）
4. **每一步可单独验证** —— 定调、配和弦、转简谱都有独立测试
