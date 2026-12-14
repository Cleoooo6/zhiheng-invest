# 智衡投资 · 明鉴投研 AI

AI 驱动的投资研究与资产管理终端。基于 React + TypeScript + Supabase + 免费大模型，提供行情分析、基金检索、持仓管理、AI 问答与投研报告生成能力。

## 在线演示

https://cleoooo6.github.io/zhiheng-invest/

## 功能亮点

- **AI 投研助手**：基于免费大模型的多轮对话、图片识别、持仓截图导入，支持流式输出与思考链展示
- **行情数据**：A 股实时行情、技术指标、资金流向，多数据源聚合与降级容错
- **基金检索**：公开基金数据检索与详情分析
- **资产管理**：持仓录入、盈亏分析、历史交易记录、收益可视化
- **持仓状态四态**：待更新 / 预估中 / 实时行情 / 已更新，互斥且唯一；QDII 只认已披露官方净值，不用指数涨跌冒充
- **切页不闪**：投资页 5 分钟本地缓存，切页回来数字不归零、无骨架跳动，后台静默刷新
- **投研报告**：自动生成投研分析报告并归档
- **账号体系**：Supabase Auth 邮箱登录，行级安全隔离用户数据

## 技术栈

- 前端：React 18、TypeScript、Vite、Tailwind CSS、shadcn/ui、Recharts
- 后端：Supabase（PostgreSQL、Auth、Edge Functions、Row Level Security）
- AI：智谱 GLM 免费模型（文本 + 视觉）
- 部署：GitHub Pages + GitHub Actions

## 本地运行

```bash
npm install
cp .env.example .env
# 编辑 .env，填入你自己的 Supabase 项目地址和 anon key
npm run dev
```

`.env.example` 中的变量：

| 变量 | 说明 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase 项目 URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase 公开 anon key |

## 后端自建

1. 在 supabase.com 创建项目
2. 依次执行 `supabase/migrations/` 下的 SQL 迁移文件
3. 部署 `supabase/functions/` 下的三个 Edge Function：
   ```bash
   supabase functions deploy financial-data --no-verify-jwt
   supabase functions deploy fund-data --no-verify-jwt
   supabase functions deploy ai-chat --no-verify-jwt
   ```
4. 若要启用 AI 问答，为 `ai-chat` 配置 `ZHIPU_API_KEY` 密钥：
   ```bash
   supabase secrets set ZHIPU_API_KEY=你的密钥
   ```

## 目录结构

```
src/
  pages/          页面（行情、持仓、AI 助手、报告、账号）
  components/     通用组件与 UI 组件
  services/       数据服务与 AI 服务
  contexts/       认证上下文
  utils/          工具函数
supabase/
  functions/      Edge Functions（行情/基金/AI）
  migrations/     数据库迁移
docs/             产品设计文档
```

## 持仓数据口径

| 状态 | 含义 |
| --- | --- |
| 待更新 | QDII 场外基金官方净值尚未披露，当天市值与盈亏暂不展示 |
| 预估中 | 由季报重仓股推算的盘中估算值，仅供参考 |
| 实时行情 | 股票 / 场内 ETF 且处于交易时段 |
| 已更新 | 官方净值已确认，或股票 / ETF 已收盘 |

- 顶部「净值口径」提示条会汇总当前是否存在预估与待披露项。
- 买入金额折算份额：确认日净值 → 最近净值 → 手动填写，不做挂起记录。
- 行情不可用时保留最后有效价格并标注更新时间，不伪装成实时。

## 更新记录

### 2026-12-14

- 持仓行状态标签统一为四态（待更新 / 预估中 / 实时行情 / 已更新），移除全部 `[估]` 标记
- 新增「净值口径」提示条，QDII 仅使用已披露官方净值
- 投资页增加 5 分钟本地缓存与首屏渐进加载，切页不再归零
- AI 头像替换为「迷你金色光核」，助手页与侧边导航统一
- 移除持仓录入的「待确认」挂起机制，改为即时计算 + 手动填净值兜底

## 安全说明

- 所有真实密钥仅通过环境变量注入，不写入代码库
- 前端只使用公开 anon key，数据库通过行级安全策略隔离用户数据
- 演示站点不包含任何私有凭据

## 免责声明

本项目仅用于技术研究与学习交流，所展示的行情与数据仅供参考，不构成任何投资建议。
