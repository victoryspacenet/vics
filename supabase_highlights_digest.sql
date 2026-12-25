-- 자주 쓰는 기능·일정·혜택 브리핑 (앱 내 알림 + 가입 이메일)
-- Netlify scheduled function `highlights-digest` 가 한국시간 오전 9시 이후 슬롯을 보냅니다.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 실행 전에는 브리핑 알림·이메일 발송을 건너뜁니다.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'vote', 'comment', 'like', 'match_complete', 'ranking',
  'notice', 'content_deletion', 'restriction_lift', 'appeal_result',
  'inquiry_reply',
  'moderation_forfeit',
  'race_reversal',
  'race_close',
  'highlights'
));

CREATE TABLE IF NOT EXISTS public.highlights_email_prefs (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.highlights_email_prefs IS
  '일정·혜택 이메일 브리핑 수신. 행이 없으면 수신(true)으로 본다.';

ALTER TABLE public.highlights_email_prefs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.highlights_email_prefs FROM PUBLIC;
REVOKE ALL ON TABLE public.highlights_email_prefs FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.highlights_email_prefs TO authenticated;
GRANT ALL ON TABLE public.highlights_email_prefs TO service_role;

DROP POLICY IF EXISTS "highlights_email_prefs_own" ON public.highlights_email_prefs;
CREATE POLICY "highlights_email_prefs_own"
  ON public.highlights_email_prefs
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.highlights_digest_runs (
  slot_key text PRIMARY KEY,
  cursor_user_id uuid,
  notif_count integer NOT NULL DEFAULT 0,
  email_count integer NOT NULL DEFAULT 0,
  done boolean NOT NULL DEFAULT false,
  skipped text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.highlights_digest_runs IS
  '한국날짜 슬롯. 같은 날은 이어서 보내고, done이면 건너뛴다.';

ALTER TABLE public.highlights_digest_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.highlights_digest_runs FROM PUBLIC;
REVOKE ALL ON TABLE public.highlights_digest_runs FROM anon;
REVOKE ALL ON TABLE public.highlights_digest_runs FROM authenticated;
GRANT ALL ON TABLE public.highlights_digest_runs TO service_role;

CREATE TABLE IF NOT EXISTS public.highlights_digest_recipients (
  slot_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emailed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (slot_key, user_id)
);

COMMENT ON TABLE public.highlights_digest_recipients IS
  '슬롯별 브리핑 수신자. 같은 날 중복 발송을 막는다.';

ALTER TABLE public.highlights_digest_recipients ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.highlights_digest_recipients FROM PUBLIC;
REVOKE ALL ON TABLE public.highlights_digest_recipients FROM anon;
REVOKE ALL ON TABLE public.highlights_digest_recipients FROM authenticated;
GRANT ALL ON TABLE public.highlights_digest_recipients TO service_role;
