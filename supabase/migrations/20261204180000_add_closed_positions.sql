-- 清仓分析记录：卖出/清仓时的成本、卖出价与实际盈亏留痕（不影响 holdings 持仓表）
CREATE TABLE public.closed_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol text,
  code text,
  name text,
  asset_type text NOT NULL DEFAULT 'stock', -- stock / etf / fund
  market text,
  close_date date NOT NULL,
  close_price numeric NOT NULL,
  avg_cost numeric NOT NULL,
  shares numeric NOT NULL,
  realized_pnl numeric,
  realized_return_pct numeric,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_closed_positions_user_date ON public.closed_positions (user_id, close_date DESC);

ALTER TABLE public.closed_positions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own closed_positions" ON public.closed_positions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own closed_positions" ON public.closed_positions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own closed_positions" ON public.closed_positions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own closed_positions" ON public.closed_positions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());
