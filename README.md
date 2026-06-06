# 易谱 · Guitar Easy

> **听到一段旋律，自动扒成你能弹的吉他谱。**

把"吉他高手扒谱的内功"拆解成可执行的算法。详见 [docs/METHODOLOGY.md](./docs/METHODOLOGY.md)。

---

## 道 · 项目使命

```
旋律输入  →  扒谱五步法  →  可弹的吉他谱
   ↓             ↓               ↓
哼唱/简谱     1.定调            和弦走向
              2.选 capo         指法谱
              3.扒低音          简谱
              4.扒和弦          歌词
              5.扒旋律
```

**不依赖外部谱源**（有谱吗 / UG / 虫虫等），把"扒谱"本身变成程序的一等公民。

---

## 当前阶段 · Phase 1（听音草稿版）

- 用户输入：麦克风哼唱 / 演示音高样本
- 算法：音高识别 + 自动定调 + 转简谱 + 推荐和弦
- 输出：只基于本次输入生成的吉他简谱草稿

**已完成**：
- [x] 开放和弦库 + 替代表 (`@lib/music/chords.ts`)
- [x] capo 选择引擎 (`@lib/simplify/pickKey.ts`)
- [x] 简谱草稿渲染 (`/transcribe`)
- [x] 麦克风音高识别 + 演示样本
- [x] 自动定调、简谱转换、和弦推荐
- [x] 简谱支持高低八度（`5'` 高音，`5,` 低音）

**进行中**：
- [ ] 从完整音频自动切分小节和段落
- [ ] 从低频/重拍识别 bass line
- [ ] 把草稿升级为完整移动端谱面

**未来**：
- [ ] Phase 2：键盘哼唱（按 1-7 模拟唱）
- [ ] Phase 3：麦克风录音 + Web Audio pitch detection (YIN/Crepe)

---

## 项目结构

```
guitar-easy/
├── app/
│   ├── page.tsx              首页
│   └── transcribe/           扒谱工具
├── components/
│   ├── ScoreView.tsx         主谱面（client，含选调）
│   ├── TabLine.tsx           六线谱 SVG（pluck 数字 / strum 箭头）
│   ├── ChordDiagram.tsx      和弦框图（svguitar）
│   └── SolfegeToken.tsx      简谱 token 渲染（含八度点）
├── lib/
│   ├── types.ts              Phrase / TabEvent / Section / Song
│   ├── music/
│   │   ├── notes.ts          音名 / 移调
│   │   └── chords.ts         开放和弦库 + 替代表
│   ├── simplify/             和弦 → 简化指法
│   │   ├── pickKey.ts        capo 选择
│   │   ├── substituteChord.ts
│   │   └── index.ts
│   └── transcribe/           ⏳ 旋律 → 谱面（核心，规划中）
│       ├── solfege.ts        简谱解析（含八度）
│       ├── keyDetection.ts   定调
│       ├── barSplit.ts       小节切分
│       ├── chordSuggestion.ts 配和弦
│       └── pipeline.ts       端到端
├── tests/
│   └── fixtures/
│       ├── audio/            测试输入音频（不作为谱源）
│       └── expected-output/  目标效果截图（只用于验收对照）
└── docs/
    └── METHODOLOGY.md        ★ 扒谱五步法
```

---

## 简谱 token 语法

```
1 2 3 4 5 6 7    中音
1' 2' 3'         高八度（' 数 = 八度数）
5, 6,            低八度
#4  b3           升降半音
_                空 sub（占位/休止）

例：3 _ 5 _ 2' _ 5 _   = 中音 mi/sol、高音 re、中音 sol（4 拍）
```

渲染时数字上下加圆点表示八度，符合传统简谱视觉。

---

## 数据模型

```ts
type Phrase = {
  chord:    string                  // 和弦名 "Em" / "Cmaj7"
  subs:     number                  // 一小节细分槽数（八分音符 = 8）
  tab?:     TabEvent[]              // 右手指弹/扫弦序列（pick 模式必需）
  melody?:  string                  // 简谱 token，空格分隔
  lyrics?:  string                  // 歌词 token（与 melody 1:1 对齐）
}

type TabEvent =
  | { type:'pluck'; sub; string:1..6; fret }   // 单弦拨
  | { type:'strum'; sub; dir:'d'|'u'; accent } // 整体上下扫
```

---

## 起步

```bash
npm install
npm run dev
# 访问 http://localhost:3000
```

---

## 设计原则

> **AI 不假装会扒谱，它把扒谱方法论变成程序。**
>
> 简谱是"听者哼唱的旋律"，不是伴奏弦序。
> 流行歌的和弦池只有 6-7 个，常见进行就那么几种——这是机器化的天然抓手。
> 一切以"能用"为第一原则。

---

## 参考资料

- 吉他世界：[扒吉他谱的基本方法](https://www.guitarworld.com.cn/tech/article/316)
- CSDN：[想要快速扒谱？快来掌握这些小技巧吧！](https://blog.csdn.net/Tilling231/article/details/110090357)
- 知乎：[吉他扒歌经验分享](https://zhuanlan.zhihu.com/p/130954291)
