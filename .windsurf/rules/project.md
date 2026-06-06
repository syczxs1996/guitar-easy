---
trigger: always_on
---

# Guitar Easy · 项目规则

## 技术栈
- Next.js 14 App Router + TypeScript + Tailwind CSS
- 路径别名：`@lib/` `@components/`

## 目录职责
- `app/`: 页面路由（App Router）
- `components/`: 纯渲染组件（ScoreView / TabLine / ChordDiagram / SolfegeToken）
- `lib/music/`: 音乐理论，纯函数（音名/和弦库）
- `lib/simplify/`: 指法简化（capo 选择 / 替代和弦）
- `lib/transcribe/`: 扒谱管道（开发中）
- `data/songs/`: 已扒好的谱样本
- 核心类型定义：`lib/types.ts`（Phrase / TabEvent / Section / Song）

## 简谱 token 语法
- `1-7` 中音，`1'` 高八度，`5,` 低八度，`#4` 升，`b3` 降，`_` 休止

## 编码约定
- `lib/` 下全部为纯函数，**不依赖 React**
- 组件只负责渲染，业务逻辑下沉到 `lib/`

## AI 行为
当用户提出新功能或新项目想法时，调用 project-kickoff skill，先完成两阶段启动（澄清目标 → 技术风险排查），再进入构建。
