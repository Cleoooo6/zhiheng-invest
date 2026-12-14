-- 修复研报删除：RLS 未命中时 PostgREST DELETE 会返回 200 但影响 0 行，前端无法感知
-- 用 SECURITY DEFINER 函数在数据库侧真正删除，并通过 WHERE user_id = auth.uid() 隔离账号
CREATE OR REPLACE FUNCTION public.delete_own_report(p_report_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.research_reports
  WHERE id = p_report_id
    AND user_id = auth.uid();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_report(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_report(uuid) TO authenticated;
