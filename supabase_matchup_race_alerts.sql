-- 매치업 역전·접전 알림
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 투표 API가 이 표를 읽고 씁니다. 실행 전에는 역전·접전 알림만 건너뛰고, 투표 자체는 그대로 됩니다.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'vote', 'comment', 'like', 'match_complete', 'ranking',
  'notice', 'content_deletion', 'restriction_lift', 'appeal_result',
  'inquiry_reply',
  'moderation_forfeit',
  'race_reversal',
  'race_close'
));

CREATE TABLE IF NOT EXISTS public.matchup_race_alert_state (
  matchup_id uuid PRIMARY KEY REFERENCES public.matchups(id) ON DELETE CASCADE,
  last_leader text CHECK (last_leader IS NULL OR last_leader IN ('left', 'right')),
  close_active boolean NOT NULL DEFAULT false,
  last_reversal_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.matchup_race_alert_state IS
  '매치업별 마지막 선두와 접전 알림 여부. 동점이 되어도 직전 선두는 유지해, 다시 앞선 쪽이 바뀌면 역전으로 본다.';

ALTER TABLE public.matchup_race_alert_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.matchup_race_alert_state FROM PUBLIC;
REVOKE ALL ON TABLE public.matchup_race_alert_state FROM anon;
REVOKE ALL ON TABLE public.matchup_race_alert_state FROM authenticated;
GRANT ALL ON TABLE public.matchup_race_alert_state TO service_role;
