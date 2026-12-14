-- 1. 用户角色枚举与 profiles 表
CREATE TYPE public.user_role AS ENUM ('user', 'admin');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  phone text,
  role public.user_role NOT NULL DEFAULT 'user'::public.user_role,
  base_currency text NOT NULL DEFAULT 'CNY',
  investment_preference text NOT NULL DEFAULT '稳健平衡型',
  risk_tolerance text NOT NULL DEFAULT '中等风险',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 安全策略辅助函数 (SECURITY DEFINER 防自循环)
CREATE OR REPLACE FUNCTION public.get_user_role(uid uuid)
RETURNS public.user_role
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = uid;
$$;

-- 注册用户自动同步触发器
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, phone, role, base_currency, investment_preference, risk_tolerance)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.phone,
    'user'::public.user_role,
    'CNY',
    '稳健平衡型',
    '中等风险'
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- profiles RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins have full access to profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.get_user_role(auth.uid()) = 'admin'::public.user_role);

CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (role IS NOT DISTINCT FROM public.get_user_role(auth.uid()));

CREATE VIEW public.public_profiles AS
  SELECT id, role, base_currency FROM public.profiles;

-- 2. 我的持仓表 (holdings)
CREATE TABLE public.holdings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  name text NOT NULL,
  market text NOT NULL, -- 'US' | 'CN_A' | 'HK' | 'JP' | 'EU'
  sector text NOT NULL DEFAULT '信息技术',
  currency text NOT NULL DEFAULT 'CNY', -- 原计价币种
  shares numeric NOT NULL CHECK (shares > 0),
  cost_price numeric NOT NULL CHECK (cost_price >= 0),
  last_price numeric NOT NULL DEFAULT 0,
  last_price_updated_at timestamptz NOT NULL DEFAULT now(),
  is_delayed boolean NOT NULL DEFAULT false,
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.holdings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own holdings" ON public.holdings
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own holdings" ON public.holdings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own holdings" ON public.holdings
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own holdings" ON public.holdings
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 3. 我的自选股表 (watchlists)
CREATE TABLE public.watchlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  name text NOT NULL,
  market text NOT NULL,
  currency text NOT NULL DEFAULT 'CNY',
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_stock_unique UNIQUE (user_id, symbol, market)
);

ALTER TABLE public.watchlists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own watchlists" ON public.watchlists
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own watchlists" ON public.watchlists
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own watchlists" ON public.watchlists
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own watchlists" ON public.watchlists
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 4. 智投 AI 对话会话表 (chat_sessions)
CREATE TABLE public.chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '新投资研究会话',
  task_type text NOT NULL DEFAULT 'stock_analysis',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own chat_sessions" ON public.chat_sessions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own chat_sessions" ON public.chat_sessions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own chat_sessions" ON public.chat_sessions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own chat_sessions" ON public.chat_sessions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 5. 智投 AI 对话消息表 (chat_messages)
CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  structured_data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own chat_messages" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own chat_messages" ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own chat_messages" ON public.chat_messages
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 6. 研究报告表 (research_reports)
CREATE TABLE public.research_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  target_symbol text NOT NULL DEFAULT '',
  target_name text NOT NULL DEFAULT '',
  report_type text NOT NULL DEFAULT 'stock_analysis',
  core_facts text NOT NULL DEFAULT '',
  business_and_financial text NOT NULL DEFAULT '',
  relevant_news text NOT NULL DEFAULT '',
  main_risks text NOT NULL DEFAULT '',
  ai_conclusion text NOT NULL DEFAULT '',
  data_source text NOT NULL DEFAULT '官方财报及交易所行情数据',
  data_updated_at timestamptz NOT NULL DEFAULT now(),
  content jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.research_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own research_reports" ON public.research_reports
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own research_reports" ON public.research_reports
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own research_reports" ON public.research_reports
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own research_reports" ON public.research_reports
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7. 投资组合诊断快照表 (portfolio_diagnostics)
CREATE TABLE public.portfolio_diagnostics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '投资组合风险与配置诊断报告',
  concentration_analysis text NOT NULL DEFAULT '',
  sector_distribution jsonb NOT NULL DEFAULT '[]'::jsonb,
  market_distribution jsonb NOT NULL DEFAULT '[]'::jsonb,
  risk_assessment text NOT NULL DEFAULT '',
  recommendations text NOT NULL DEFAULT '',
  uncomputable_metrics text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.portfolio_diagnostics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own portfolio_diagnostics" ON public.portfolio_diagnostics
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own portfolio_diagnostics" ON public.portfolio_diagnostics
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own portfolio_diagnostics" ON public.portfolio_diagnostics
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 8. 市场行情与指数缓存表 (market_quotes_cache)
CREATE TABLE public.market_quotes_cache (
  symbol text PRIMARY KEY,
  name text NOT NULL,
  market text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  change_amount numeric NOT NULL DEFAULT 0,
  change_percent numeric NOT NULL DEFAULT 0,
  open_price numeric NOT NULL DEFAULT 0,
  high_price numeric NOT NULL DEFAULT 0,
  low_price numeric NOT NULL DEFAULT 0,
  prev_close numeric NOT NULL DEFAULT 0,
  volume numeric NOT NULL DEFAULT 0,
  turnover numeric NOT NULL DEFAULT 0,
  pe_ratio numeric DEFAULT 0,
  pb_ratio numeric DEFAULT 0,
  market_cap numeric DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'open', -- 'open' | 'closed' | 'delayed' | 'unavailable'
  is_delayed boolean NOT NULL DEFAULT false,
  delay_description text DEFAULT '',
  data_source text NOT NULL DEFAULT '全球合规金融数据中心',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.market_quotes_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read market quotes" ON public.market_quotes_cache
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Authenticated users or admin can update market quotes" ON public.market_quotes_cache
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- 9. 外汇汇率表 (fx_rates)
CREATE TABLE public.fx_rates (
  pair text PRIMARY KEY, -- 'USD/CNY', 'HKD/CNY', 'JPY/CNY', 'EUR/CNY'
  from_currency text NOT NULL,
  to_currency text NOT NULL,
  rate numeric NOT NULL DEFAULT 1.0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read fx_rates" ON public.fx_rates
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Authenticated users can manage fx_rates" ON public.fx_rates
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- 10. 市场新闻与重大事件表 (market_news)
CREATE TABLE public.market_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  summary text NOT NULL,
  content text DEFAULT '',
  source text NOT NULL,
  market text NOT NULL DEFAULT 'GLOBAL',
  related_symbols text[] DEFAULT '{}'::text[],
  published_at timestamptz NOT NULL DEFAULT now(),
  sentiment text NOT NULL DEFAULT 'neutral',
  impact_analysis text DEFAULT ''
);

ALTER TABLE public.market_news ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read market_news" ON public.market_news
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert market_news" ON public.market_news
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- 插入基准外汇汇率种子数据
INSERT INTO public.fx_rates (pair, from_currency, to_currency, rate, updated_at)
VALUES
  ('USD/CNY', 'USD', 'CNY', 7.2385, now()),
  ('HKD/CNY', 'HKD', 'CNY', 0.9312, now()),
  ('JPY/CNY', 'JPY', 'CNY', 0.0482, now()),
  ('EUR/CNY', 'EUR', 'CNY', 7.8420, now()),
  ('CNY/CNY', 'CNY', 'CNY', 1.0000, now()),
  ('USD/USD', 'USD', 'USD', 1.0000, now()),
  ('CNY/USD', 'CNY', 'USD', 0.1381, now()),
  ('HKD/USD', 'HKD', 'USD', 0.1286, now()),
  ('JPY/USD', 'JPY', 'USD', 0.0066, now()),
  ('EUR/USD', 'EUR', 'USD', 1.0833, now())
ON CONFLICT (pair) DO UPDATE SET rate = EXCLUDED.rate, updated_at = EXCLUDED.updated_at;

-- 插入首批主要市场指数基准种子数据（标明真实数据来源与延迟状态）
INSERT INTO public.market_quotes_cache 
(symbol, name, market, price, change_amount, change_percent, open_price, high_price, low_price, prev_close, volume, turnover, currency, status, is_delayed, delay_description, data_source, updated_at)
VALUES
  ('SPX', '标普500指数 (S&P 500)', 'US', 5983.25, 21.40, 0.36, 5965.10, 5991.30, 5958.80, 5961.85, 2450000000, 185000000000, 'USD', 'closed', true, '延迟15分钟', '纽约证券交易所 / 标普道琼斯', now()),
  ('IXIC', '纳斯达克综合指数 (NASDAQ)', 'US', 19182.15, 128.60, 0.67, 19080.50, 19210.40, 19045.20, 19053.55, 3120000000, 210000000000, 'USD', 'closed', true, '延迟15分钟', '纳斯达克交易所', now()),
  ('DJI', '道琼斯工业平均指数 (DJIA)', 'US', 44782.00, -112.30, -0.25, 44850.10, 44920.00, 44690.30, 44894.30, 380000000, 42000000000, 'USD', 'closed', true, '延迟15分钟', '标普道琼斯指数', now()),
  ('000001.SH', '上证指数 (SSEC)', 'CN_A', 3384.20, 28.50, 0.85, 3358.40, 3392.10, 3355.20, 3355.70, 38500000000, 620000000000, 'CNY', 'closed', false, '日终行情已归档', '上海证券交易所', now()),
  ('399001.SZ', '深证成指 (SZSE)', 'CN_A', 10815.60, 125.80, 1.18, 10695.00, 10840.50, 10680.10, 10689.80, 42000000000, 780000000000, 'CNY', 'closed', false, '日终行情已归档', '深圳证券交易所', now()),
  ('HSI', '恒生指数 (Hang Seng)', 'HK', 19825.40, -82.60, -0.41, 19910.20, 19960.80, 19780.10, 19908.00, 1820000000, 98000000000, 'HKD', 'closed', true, '延迟15分钟', '香港交易所', now()),
  ('N225', '日经225指数 (Nikkei 225)', 'JP', 38780.10, 195.40, 0.51, 38620.00, 38850.20, 38580.40, 38584.70, 950000000, 2400000000000, 'JPY', 'closed', true, '延迟15分钟', '东京证券交易所', now()),
  ('STOXX50', '欧洲斯托克50指数 (Euro Stoxx 50)', 'EU', 4820.60, 18.20, 0.38, 4805.10, 4832.40, 4798.50, 4802.40, 680000000, 38000000000, 'EUR', 'closed', true, '延迟15分钟', '泛欧交易所及斯托克', now())
ON CONFLICT (symbol) DO UPDATE SET 
  price = EXCLUDED.price, 
  change_percent = EXCLUDED.change_percent,
  updated_at = EXCLUDED.updated_at;

-- 插入首批基准热门市场新闻
INSERT INTO public.market_news (title, summary, content, source, market, related_symbols, published_at, sentiment, impact_analysis)
VALUES
  ('美联储维持基准利率预期明朗，高科技权重股展现估值韧性', '最新宏观经济数据显示劳动力市场逐步回归平衡，市场对降息周期的预期趋于理性，标普与纳指维持高位震荡。', '美联储多位官员重申数据依赖原则，通胀趋向2%目标的进展基本符合预期。科技巨头AI相关资本开支持续受到投资者关注。', '路透金融终端 / 彭博宏观', 'US', ARRAY['SPX', 'IXIC', 'AAPL', 'MSFT', 'NVDA'], now() - interval '2 hours', 'neutral', '宏观流动性边际改善，重点观察科技巨头AI资本开支的营收转化比率。'),
  ('中国A股市场多项产业政策提振信心，高端制造与新质生产力板块表现活跃', '证监会深化中长期资金入市引导机制，高股息资产与战略新兴产业双轮驱动，沪深两市成交维持万亿级水平。', '相关部委联合出台支持设备更新和消费品以旧换新的配套金融政策，智能装备、新能源电网和半导体供应链估值迎来修复。', '证券时报 / 财新网', 'CN_A', ARRAY['000001.SH', '399001.SZ', '600519.SH', '300750.SZ'], now() - interval '4 hours', 'bullish', '政策利好明确，但需甄别各细分行业业绩兑现期，避免跟风追高估值泡沫。'),
  ('港股科技与医药龙头估值具备性价比，南向资金连续呈现净买入', '恒生科技指数在近期调整后企稳，海外资本重新评估中国资产安全边际，互联互通机制南向资金持续布局核心资产。', '互联网巨头回购力度加大，分红收益率提供一定下行防御空间；创新药出海授权交易频出，为板块注入基本面催化剂。', '香港经济日报 / 港交所公告', 'HK', ARRAY['HSI', '0700.HK', '9988.HK', '3690.HK'], now() - interval '6 hours', 'neutral', '港股受海外流动性与地缘因素综合影响，宜采取哑铃型配置策略（高股息+核心成长）。')
ON CONFLICT DO NOTHING;
