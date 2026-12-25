-- 역전·접전 이메일은 매치업당 1회만 보낸다.
-- 종 알림(앱 안)은 기존처럼 역전·접전 조건에서 갈 수 있다.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 실행 전에는 이메일 횟수 제한이 적용되지 않습니다.

ALTER TABLE public.matchup_race_alert_state
  ADD COLUMN IF NOT EXISTS email_sent_at timestamptz;

COMMENT ON COLUMN public.matchup_race_alert_state.email_sent_at IS
  '이 매치업에서 역전·접전 이메일을 한 번이라도 보낸 시각. 있으면 이후 이메일은 보내지 않는다.';
