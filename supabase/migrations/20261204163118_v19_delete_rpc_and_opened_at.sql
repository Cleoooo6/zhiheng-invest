ALTER TABLE public.holdings ADD COLUMN IF NOT EXISTS opened_at date;

CREATE OR REPLACE FUNCTION public.delete_own_holding(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE deleted_count integer;
BEGIN
  DELETE FROM public.holdings WHERE id = p_id AND user_id = auth.uid();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END; $$;

CREATE OR REPLACE FUNCTION public.delete_own_transaction(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE deleted_count integer;
BEGIN
  DELETE FROM public.transactions WHERE id = p_id AND user_id = auth.uid();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END; $$;

CREATE OR REPLACE FUNCTION public.delete_own_watchlist(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE deleted_count integer;
BEGIN
  DELETE FROM public.watchlists WHERE id = p_id AND user_id = auth.uid();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END; $$;

REVOKE ALL ON FUNCTION public.delete_own_holding(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_own_transaction(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_own_watchlist(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_holding(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_own_transaction(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_own_watchlist(uuid) TO authenticated;
