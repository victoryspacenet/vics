-- 최종 매치업 투표 시간을 데이터베이스 시각 기준으로 24시간 또는 48시간에 맞춘다.
-- Supabase SQL Editor에서 한 번 실행하세요.

CREATE OR REPLACE FUNCTION public.anchor_matchup_vote_window(
  p_matchup_id uuid,
  p_hours integer
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hours integer := CASE WHEN COALESCE(p_hours, 24) >= 36 THEN 48 ELSE 24 END;
  v_exp timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요해요' USING ERRCODE = '42501';
  END IF;

  UPDATE public.matchups m
  SET expires_at = m.created_at + make_interval(hours => v_hours)
  WHERE m.id = p_matchup_id
    AND m.user_id = auth.uid()
    AND m.right_type IS NULL
  RETURNING m.expires_at INTO v_exp;

  RETURN v_exp;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_matchup_vote_window(
  p_matchup_id uuid,
  p_hours integer
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hours integer := CASE WHEN COALESCE(p_hours, 24) >= 36 THEN 48 ELSE 24 END;
  v_exp timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '로그인이 필요해요' USING ERRCODE = '42501';
  END IF;

  UPDATE public.matchups m
  SET
    challenger_joined_at = now(),
    expires_at = now() + make_interval(hours => v_hours)
  WHERE m.id = p_matchup_id
    AND m.right_user_id = auth.uid()
    AND m.right_type IS NOT NULL
  RETURNING m.expires_at INTO v_exp;

  RETURN v_exp;
END;
$$;

REVOKE ALL ON FUNCTION public.anchor_matchup_vote_window(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_matchup_vote_window(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.anchor_matchup_vote_window(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.open_matchup_vote_window(uuid, integer) TO authenticated;

COMMENT ON FUNCTION public.anchor_matchup_vote_window(uuid, integer) IS
  '매치업 생성 직후 expires_at을 created_at + 24시간 또는 48시간으로 맞춘다.';
COMMENT ON FUNCTION public.open_matchup_vote_window(uuid, integer) IS
  '양쪽 게시가 끝난 시각(now)부터 투표 마감을 24시간 또는 48시간으로 맞춘다.';
