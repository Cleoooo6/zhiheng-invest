# Design System: 智衡投资 (明鉴投研 AI) - 理性金融投研与资产管理终端

## Vibe
- Institutional Financial SaaS (Dieter Rams functionalism × Modern Bloomberg-style Clarity)
- 简约、大方、理性、专业、克制。采用成熟金融机构 SaaS 风格，高信息密度与舒适留白的精确平衡。

## Color
- Primary: #1E40AF (深邃金融蓝，用于关键按钮、核心选中态、图表主线条，低饱和高信赖度)
- On Primary: #FFFFFF
- Accent: #0284C7 (科技天蓝，用于数据微聚焦、次级操作与次要指标)
- On Accent: #FFFFFF
- Background: #F8FAFC (浅蓝灰色明亮净洁底色，极简护眼)
- Foreground: #0F172A (近黑炭蓝文字，极高可读性，符合 WCAG AA 标准)
- Muted: #F1F5F9 (浅灰底色，用于表头、卡片背景色和徽章)
- Border: #E2E8F0 (精致淡灰色线条，表格与卡片清晰分割)
- Secondary: #334155 (深石板灰，用于次级文字和辅助标签)

## Financial Semantic Indicators
- Stock Rise (涨): #DC2626 (中国标准红或国际绿按设置可调，默认醒目专业红 #DC2626，绿 #16A34A)
- Stock Fall (跌): #16A34A (专业绿)
- Warning/Uncertainty: #D97706 (琥珀色警示标签)

## Typography
- Heading: Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif (weight: 600, 700)
- Body: Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif (weight: 400, 500)
- Numeric Font: "JetBrains Mono", "Roboto Mono", Consolas, monospace (用于股票价格、盈亏、百分比、涨跌幅，确保 tabular-nums 垂直等宽严格对齐)

## Visual Language
- 核心视觉签名：高精度金融数据格网与 Tabular 数据排版，严谨的数字对齐与细微的深色专业分界线；卡片采用 1px 细微柔和边框，无夸张阴影。
- 材质与深度：2 层微妙标高，背景采用浅灰净白（#F8FAFC），卡片采用纯白（#FFFFFF），悬浮态强化 border 颜色（#CBD5E1）。
- 容器与按钮：严谨的 6px 圆角（rounded-md），按钮紧凑利落（h-9 或 h-8），拒绝大圆角胶囊与软绵质感。
- 布局节奏：左侧固定清晰导览，主内容区采用结构化仪表板栅格；每页顶部常设指标摘要卡片，主体为数据表/图表与研报结构。

## AI Avatar
- AI 头像统一为「迷你金色光核」（`src/components/ui/MiniAiOrb.tsx`，22px）：径向渐变为 `#fff6dc → #f4c85c → #d99a2b → #8a5a12 → #35240a`，外发光 8px `rgba(232,180,74,.4)`，内阴影塑造球体，外围 2px `border-primary/25` 光圈。
- 面部只用两只 2.5px 深褐短横眼（`#2a1b05`），5 秒周期的轻微眨动（`scaleY(1) → (0.1)`），不使用瞳孔高光、腮红、嘴部或任何卡通五官。
- 头像容器保持 `w-7 h-7 rounded bg-primary/10`，与消息气泡左对齐，禁止放大成大插图。

## Data State Labels
- 状态标签为持仓行唯一状态位，使用 `inline-flex h-5 rounded-sm px-1.5 text-[11px] leading-none` 的等宽小标签，颜色语义：
  - 待更新 → 琥珀（`text-amber-600 bg-amber-500/10 border-amber-500/25`）
  - 预估中 → 金色（`text-primary bg-primary/10 border-primary/25`）
  - 实时行情 / 已更新 → 中性灰（`text-muted-foreground bg-muted border-border`）
- 禁止再叠加 `[估]` 之类的方括号文字标记，也禁止用红绿涨跌色表达状态。
- 「净值口径」提示条固定置于指标卡下方，圆点金色呼吸代表存在预估，绿色常亮代表全部确认。
- 首屏加载使用 2px 金色 `zh-sync` 扫光进度线 + 数字位 shimmer 占位，不使用大型骨架卡片或整页 spinner。

## Animation
- 入场：简洁淡入 150ms，无弹跳或炫目位移。
- 交互：按钮与行悬停背景微过渡 120ms，保持极速响应感。
- 滚动/过渡：图表平滑过渡，无干扰性动效。

## Forbidden
- 严禁使用任何 Emoji 表情符号，统一使用 Lucide 矢量线性图标。
- 严禁使用卡通图标、夸张彩色渐变、大面积色块铺底或游戏化设计。
- 严禁将旧价格伪装成实时价格，必须清晰标记数据来源与更新时间。

## Additional Notes
- 所有界面文案、提示与错误信息均使用标准中文。
- 关键金额支持隐匿/明文切换（保护隐私）。
- 涉及跨币种时，严格展示计价货币符号并提供汇率换算明细与时间。
