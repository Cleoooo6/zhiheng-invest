import React from 'react';

export interface AIHeroProps {
  onStart: () => void;
  onQuick: (q: string) => void;
}

const QUICK_ITEMS = [
  {
    title: '分析我的持仓',
    desc: '结合真实持仓评估风险',
    q: '请结合我的持仓，逐一评估主要标的当前的风险与机会。',
  },
  {
    title: '今日市场异动',
    desc: '异动原因与数据佐证',
    q: '今天市场有哪些值得关注的异动？请结合公开数据说明原因。',
  },
  {
    title: '生成一份研报',
    desc: '市场环境速览',
    q: '帮我生成一份关于当前 A 股市场环境的简要研报。',
  },
];

const HERO_CSS = `
@keyframes zh-breathe {
  0%, 100% { transform: scale(1); opacity: .92; }
  50% { transform: scale(1.045); opacity: 1; }
}
@keyframes zh-orbit {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes zh-blink {
  0%, 92%, 100% { transform: scaleY(1); opacity: .9; }
  95% { transform: scaleY(.12); opacity: .55; }
}
@keyframes zh-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}
@keyframes zh-rise {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
.zh-anim { will-change: transform, opacity, filter; }
.zh-rise { opacity: 0; animation: zh-rise .6s ease-out forwards; }
@media (prefers-reduced-motion: reduce) {
  .zh-anim { animation: none !important; }
  .zh-rise { animation: none !important; opacity: 1 !important; }
}
`;

const DUST = [
  { left: '6%', top: '38%', size: 2, dur: '6.5s', delay: '0s' },
  { left: '84%', top: '26%', size: 2, dur: '7.5s', delay: '.6s' },
  { left: '76%', top: '78%', size: 2, dur: '5.5s', delay: '.9s' },
  { left: '18%', top: '82%', size: 2, dur: '8s', delay: '.3s' },
];

/** AI 首屏欢迎页：金色液态光核 + 引导文案 + 快捷提问 */
export const AIHero: React.FC<AIHeroProps> = ({ onStart, onQuick }) => (
  <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center px-6 py-5 md:py-10 text-center overflow-y-auto">
    <style>{HERO_CSS}</style>

    {/* 金色液态光核 */}
    <div className="relative shrink-0 w-[128px] h-[128px] mb-5 md:mb-8 md:w-[196px] md:h-[196px]">
      <div className="absolute inset-0 zh-anim" style={{ animation: 'zh-float 6s ease-in-out infinite' }}>
        {/* 底部辉光 */}
        <div
          className="absolute -inset-[14%] rounded-full zh-anim"
          style={{
            background:
              'radial-gradient(circle, rgba(232,180,74,0.28) 0%, rgba(232,180,74,0.06) 45%, transparent 70%)',
            filter: 'blur(18px)',
            animation: 'zh-breathe 4s ease-in-out infinite',
          }}
        />

        {/* 外圈轨道 */}
        <div className="absolute inset-0 rounded-full border border-primary/20" />
        <div
          className="absolute inset-0 rounded-full border border-transparent border-t-primary/70 border-r-primary/25 zh-anim"
          style={{ animation: 'zh-orbit 14s linear infinite' }}
        />

        {/* 光核本体 */}
        <div
          className="absolute inset-[10%] rounded-full zh-anim overflow-hidden"
          style={{
            background:
              'radial-gradient(circle at 34% 28%, #fff6dc 0%, #f4c85c 24%, #d99a2b 50%, #8a5a12 76%, #35240a 100%)',
            boxShadow:
              '0 0 60px rgba(232,180,74,0.35), inset 0 -16px 30px rgba(0,0,0,0.45), inset 0 10px 22px rgba(255,240,200,0.30)',
            animation: 'zh-breathe 3.6s ease-in-out infinite',
          }}
        >
          {/* 内部流动 */}
          <div
            className="absolute inset-[12%] rounded-full zh-anim blur-[5px] md:blur-[10px]"
            style={{
              background:
                'conic-gradient(from 0deg, transparent 0%, rgba(255,240,200,0.55) 18%, transparent 38%, rgba(232,180,74,0.45) 62%, transparent 82%)',
              mixBlendMode: 'screen',
              opacity: 0.55,
              animation: 'zh-orbit 9s linear infinite',
            }}
          />

          {/* 高光 */}
          <div className="absolute left-[24%] top-[20%] w-4 h-2.5 md:w-5 md:h-3 rounded-full bg-white/60 blur-[3px] md:blur-[6px] -rotate-[20deg]" />

          {/* 眼睛 */}
          <div
            className="absolute top-[46%] left-[33%] w-[9px] h-[4px] rounded-full bg-[#2a1b05]/85 zh-anim"
            style={{ transformOrigin: 'center', animation: 'zh-blink 6.5s infinite' }}
          />
          <div
            className="absolute top-[46%] left-[57%] w-[9px] h-[4px] rounded-full bg-[#2a1b05]/85 zh-anim"
            style={{ transformOrigin: 'center', animation: 'zh-blink 6.5s infinite', animationDelay: '.18s' }}
          />
        </div>

        {/* 金粉尘 */}
        {DUST.map((d, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-primary/40 zh-anim"
            style={{
              left: d.left,
              top: d.top,
              width: d.size,
              height: d.size,
              animation: `zh-float ${d.dur} ease-in-out infinite`,
              animationDelay: d.delay,
            }}
          />
        ))}
      </div>
    </div>

    {/* 文案 */}
    <h1
      className="zh-rise text-[22px] md:text-[32px] font-semibold tracking-tight text-balance text-foreground"
      style={{ animationDelay: '0ms' }}
    >
      我是你的 AI 投资助手
    </h1>
    <p
      className="zh-rise mt-2.5 text-[12.5px] leading-[1.75] md:mt-3 md:text-[14px] md:leading-relaxed text-muted-foreground max-w-[460px] text-pretty"
      style={{ animationDelay: '90ms' }}
    >
      说出标的、持仓或一条新闻，我会结合行情、财务、公告与你的真实记录给出判断 —— 只讲客观事实，不荐股、不承诺收益。
    </p>

    <button
      type="button"
      onClick={onStart}
      className="zh-rise mt-5 h-10 px-6 md:mt-7 md:h-11 md:px-7 text-[14px] font-medium !rounded-[3px] bg-primary text-primary-foreground hover:bg-primary/90 transition-all hover:-translate-y-px hover:shadow-[0_0_24px_rgba(232,180,74,0.28)]"
      style={{ animationDelay: '180ms' }}
    >
      点击开启对话吧
    </button>

    {/* 快捷入口 */}
    <div
      className="zh-rise mt-5 md:mt-6 w-full max-w-[560px] grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-2.5"
      style={{ animationDelay: '270ms' }}
    >
      {QUICK_ITEMS.map((item) => (
        <div
          key={item.title}
          role="button"
          tabIndex={0}
          onClick={() => onQuick(item.q)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onQuick(item.q);
            }
          }}
          className="group cursor-pointer !rounded-[3px] border border-white/[0.08] bg-white/[0.02] hover:border-primary/40 hover:bg-white/[0.04] px-3.5 py-2.5 md:py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="text-[13px] font-medium text-foreground group-hover:text-primary transition-colors">
            {item.title}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">{item.desc}</div>
        </div>
      ))}
    </div>
  </div>
);

export default AIHero;
