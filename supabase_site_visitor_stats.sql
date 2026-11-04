-- =============================================================================
-- VICS — 사이트 방문객 (관리자 대시보드 실시간 현황)
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
--
-- 날짜는 Asia/Seoul.
-- 일일 방문자: 오늘 처음 온 브라우저를 한 번만.
-- 월간 방문자: 그 달에 한 번이라도 온 브라우저를 한 번만. 일일 방문자의 합이 아님.
-- 일일 페이지뷰: 새로고침이 아닌 접속마다. 같은 사람이 두 번 들어와도 각각 센다.
-- 월간 페이지뷰: 그 달 일일 페이지뷰의 합.
-- 같은 탭 새로고침은 클라이언트가 호출하지 않는다.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.site_visitor_days (
  visitor_key uuid NOT NULL,
  visited_on date NOT NULL,
  pageviews integer NOT NULL DEFAULT 0 CHECK (pageviews >= 0),
  PRIMARY KEY (visitor_key, visited_on)
);

CREATE INDEX IF NOT EXISTS site_visitor_days_visited_on_idx
  ON public.site_visitor_days (visited_on, visitor_key);

COMMENT ON TABLE public.site_visitor_days IS
  '브라우저 방문 키별 한국 날짜 한 줄. pageviews는 새로고침을 제외한 접속 수.';

ALTER TABLE public.site_visitor_days ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.site_visitor_days FROM PUBLIC;
REVOKE ALL ON TABLE public.site_visitor_days FROM anon;
REVOKE ALL ON TABLE public.site_visitor_days FROM authenticated;

CREATE OR REPLACE FUNCTION public.record_site_visit(p_visitor_key uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day date := (timezone('Asia/Seoul', now()))::date;
BEGIN
  IF p_visitor_key IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.site_visitor_days (visitor_key, visited_on, pageviews)
  VALUES (p_visitor_key, v_day, 1)
  ON CONFLICT (visitor_key, visited_on) DO UPDATE
  SET pageviews = public.site_visitor_days.pageviews + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.record_site_visit(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_visit(uuid) TO anon, authenticated;

COMMENT ON FUNCTION public.record_site_visit(uuid) IS
  '한국 날짜 기준 접속 1회. 같은 탭 새로고침은 클라이언트가 호출하지 않는다.';

CREATE OR REPLACE FUNCTION public.get_admin_visitor_stats()
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (timezone('Asia/Seoul', now()))::date;
  v_month date := date_trunc('month', v_today)::date;
  v_next date := (v_month + interval '1 month')::date;
  v_daily_visitors int;
  v_monthly_visitors int;
  v_daily_pageviews int;
  v_monthly_pageviews int;
BEGIN
  IF NOT public.is_active_admin_operator() THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT count(*)::int INTO v_daily_visitors
  FROM public.site_visitor_days
  WHERE visited_on = v_today;

  SELECT count(DISTINCT visitor_key)::int INTO v_monthly_visitors
  FROM public.site_visitor_days
  WHERE visited_on >= v_month AND visited_on < v_next;

  SELECT coalesce(sum(pageviews), 0)::int INTO v_daily_pageviews
  FROM public.site_visitor_days
  WHERE visited_on = v_today;

  SELECT coalesce(sum(pageviews), 0)::int INTO v_monthly_pageviews
  FROM public.site_visitor_days
  WHERE visited_on >= v_month AND visited_on < v_next;

  RETURN json_build_object(
    'daily_visitors', coalesce(v_daily_visitors, 0),
    'monthly_visitors', coalesce(v_monthly_visitors, 0),
    'daily_pageviews', coalesce(v_daily_pageviews, 0),
    'monthly_pageviews', coalesce(v_monthly_pageviews, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_visitor_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_visitor_stats() TO anon, authenticated;

COMMENT ON FUNCTION public.get_admin_visitor_stats() IS
  '관리자 대시보드: 한국 시간 일일·월간 순 방문자와 페이지뷰. 월간 방문자는 사람(브라우저)당 한 번, 월간 페이지뷰는 일일 페이지뷰의 합.';
