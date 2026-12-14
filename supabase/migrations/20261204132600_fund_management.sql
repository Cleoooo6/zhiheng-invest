-- v16 升级：基金投资管理相关表与画像字段。全部幂等，保留现有数据。

CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  asset_code text NOT NULL,
  asset_name text NOT NULL,
  asset_type text NOT NULL,
  operation text NOT NULL,
  trade_date date NOT NULL,
  price numeric,
  quantity numeric,
  amount numeric NOT NULL DEFAULT 0,
  fee numeric NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  related_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON public.transactions (user_id, trade_date DESC);

CREATE TABLE IF NOT EXISTS public.sip_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  fund_code text NOT NULL,
  fund_name text NOT NULL,
  amount numeric NOT NULL,
  frequency text NOT NULL,
  execute_day integer,
  status text NOT NULL DEFAULT 'active',
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  last_executed date,
  total_invested numeric NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sip_plans_user_idx ON public.sip_plans (user_id, status);

CREATE TABLE IF NOT EXISTS public.fund_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  from_code text NOT NULL,
  from_name text NOT NULL,
  to_code text NOT NULL,
  to_name text NOT NULL,
  from_shares numeric NOT NULL,
  confirm_nav numeric,
  to_shares numeric,
  fee numeric NOT NULL DEFAULT 0,
  confirm_date date NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fund_conversions_user_idx ON public.fund_conversions (user_id, confirm_date DESC);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS investment_horizon text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS investment_goal text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS investment_style text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS max_drawdown numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS liquidity_need text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_assets text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS investment_experience text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_updated_at timestamptz;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sip_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_conversions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='transactions' AND policyname='own_transactions_all') THEN
    CREATE POLICY own_transactions_all ON public.transactions FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='sip_plans' AND policyname='own_sip_all') THEN
    CREATE POLICY own_sip_all ON public.sip_plans FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='fund_conversions' AND policyname='own_conversions_all') THEN
    CREATE POLICY own_conversions_all ON public.fund_conversions FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;
