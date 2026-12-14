-- 清仓分析字段对齐（asset_code / asset_name / sell_price / sell_quantity）
-- 兼容已存在的 code / name / close_price / shares 列，写入任一命名都会被触发器同步到另一侧
ALTER TABLE public.closed_positions
  ADD COLUMN IF NOT EXISTS asset_code text,
  ADD COLUMN IF NOT EXISTS asset_name text,
  ADD COLUMN IF NOT EXISTS sell_price numeric,
  ADD COLUMN IF NOT EXISTS sell_quantity numeric;

UPDATE public.closed_positions
SET asset_code = COALESCE(asset_code, code, symbol),
    asset_name = COALESCE(asset_name, name),
    sell_price = COALESCE(sell_price, close_price),
    sell_quantity = COALESCE(sell_quantity, shares)
WHERE asset_code IS NULL OR asset_name IS NULL OR sell_price IS NULL OR sell_quantity IS NULL;

CREATE OR REPLACE FUNCTION public.closed_positions_sync_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.asset_code := COALESCE(NEW.asset_code, NEW.code, NEW.symbol);
  NEW.asset_name := COALESCE(NEW.asset_name, NEW.name);
  NEW.sell_price := COALESCE(NEW.sell_price, NEW.close_price);
  NEW.sell_quantity := COALESCE(NEW.sell_quantity, NEW.shares);

  NEW.code := COALESCE(NEW.code, NEW.asset_code);
  NEW.name := COALESCE(NEW.name, NEW.asset_name);
  NEW.close_price := COALESCE(NEW.close_price, NEW.sell_price);
  NEW.shares := COALESCE(NEW.shares, NEW.sell_quantity);

  -- 清仓收益与收益率按口径自动计算（仅在未显式提供时）
  IF NEW.avg_cost IS NOT NULL AND NEW.sell_price IS NOT NULL AND NEW.sell_quantity IS NOT NULL THEN
    NEW.realized_pnl := COALESCE(NEW.realized_pnl, (NEW.sell_price - NEW.avg_cost) * NEW.sell_quantity);
    IF NEW.avg_cost <> 0 THEN
      NEW.realized_return_pct := COALESCE(NEW.realized_return_pct, (NEW.sell_price - NEW.avg_cost) / NEW.avg_cost * 100);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_closed_positions_sync_columns ON public.closed_positions;
CREATE TRIGGER trg_closed_positions_sync_columns
BEFORE INSERT OR UPDATE ON public.closed_positions
FOR EACH ROW EXECUTE FUNCTION public.closed_positions_sync_columns();

-- RLS 四策略（重建为幂等版本）
ALTER TABLE public.closed_positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own closed_positions" ON public.closed_positions;
DROP POLICY IF EXISTS "Users can insert own closed_positions" ON public.closed_positions;
DROP POLICY IF EXISTS "Users can update own closed_positions" ON public.closed_positions;
DROP POLICY IF EXISTS "Users can delete own closed_positions" ON public.closed_positions;

CREATE POLICY "Users can view own closed_positions" ON public.closed_positions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own closed_positions" ON public.closed_positions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own closed_positions" ON public.closed_positions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own closed_positions" ON public.closed_positions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_closed_positions_user_date ON public.closed_positions (user_id, close_date DESC);
