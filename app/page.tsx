import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12">
      <header className="mb-10">
        <h1 className="text-4xl font-bold tracking-tight">易谱</h1>
        <p className="text-stone-500 mt-2">会三个和弦，弹一千首歌。</p>
      </header>

      <section className="mb-8">
        <h2 className="text-sm font-medium text-stone-500 mb-3 uppercase tracking-wider">扒谱工具</h2>
        <Link
          href="/transcribe"
          className="block p-5 bg-white border border-rose-200 rounded-lg hover:shadow-md transition group"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-rose-500 text-white flex items-center justify-center text-xl shadow group-hover:scale-105 transition-transform">
              ●
            </div>
            <div className="flex-1">
              <div className="font-semibold text-stone-900">扫谱 · 按素材类型选择扒歌流程</div>
              <div className="text-xs text-stone-500 mt-0.5">
                哼唱/单音旋律走 pitch 检测，吉他片段和完整歌曲进入更合适的分析路线
              </div>
            </div>
            <span className="text-stone-400 text-xl">›</span>
          </div>
        </Link>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-medium text-stone-500 mb-2 uppercase tracking-wider">测试素材</h2>
        <p className="text-sm leading-6 text-stone-600">
          参考截图和完整测试音频已放到 <code className="rounded bg-stone-100 px-1">tests/fixtures</code>。
          这些文件只作为验收输入，不再作为内置曲库或预制谱面参与生成。
        </p>
      </section>

      <footer className="mt-16 text-xs text-stone-400">
        道生一 · 一首歌的简化即可见整个项目的灵魂
      </footer>
    </main>
  )
}
