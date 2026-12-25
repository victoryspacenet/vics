-- 하루에 두 번(한국시간 09:00, 17:00) 가장 치열했던 매치업을 고정 공지로 올리는 상태 표.
-- Netlify scheduled function `hottest-matchup-notice` 가 읽고 씁니다.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 실행 전에는 같은 슬롯을 다시 올려도 막지 못하고, 공지 게시 자체는 함수가 건너뜁니다.

CREATE TABLE IF NOT EXISTS public.hottest_matchup_notice_runs (
  slot_key text PRIMARY KEY,
  matchup_id uuid,
  notice_id uuid,
  skipped text,
  posted_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.hottest_matchup_notice_runs IS
  '박빙 매치업 고정 공지 슬롯. slot_key는 한국날짜와 09/17 시각. 같은 슬롯은 한 번만 게시한다.';

ALTER TABLE public.hottest_matchup_notice_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.hottest_matchup_notice_runs FROM PUBLIC;
REVOKE ALL ON TABLE public.hottest_matchup_notice_runs FROM anon;
REVOKE ALL ON TABLE public.hottest_matchup_notice_runs FROM authenticated;
GRANT ALL ON TABLE public.hottest_matchup_notice_runs TO service_role;
