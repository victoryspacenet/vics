-- 1:1 문의·이의신청 작성은 로그인한 회원만.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 문의 insert는 원래 auth.uid() = user_id 이지만, 이의는 authenticated 이면
-- 아무 user_id 나 넣을 수 있어 본인 계정으로 좁힙니다.

REVOKE INSERT ON TABLE public.inquiries FROM anon;
REVOKE INSERT ON TABLE public.appeals FROM anon;
REVOKE INSERT ON TABLE public.appeal_follow_ups FROM anon;

GRANT INSERT ON TABLE public.inquiries TO authenticated;
GRANT INSERT ON TABLE public.appeals TO authenticated;
GRANT INSERT ON TABLE public.appeal_follow_ups TO authenticated;

DROP POLICY IF EXISTS "inquiries_user_insert" ON public.inquiries;
CREATE POLICY "inquiries_user_insert"
  ON public.inquiries
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "appeals_insert_auth" ON public.appeals;
CREATE POLICY "appeals_insert_auth"
  ON public.appeals
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id IS NOT NULL AND user_id = (auth.uid())::text);

DROP POLICY IF EXISTS "follow_ups_insert_auth" ON public.appeal_follow_ups;
CREATE POLICY "follow_ups_insert_auth"
  ON public.appeal_follow_ups
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.role() = 'authenticated');
