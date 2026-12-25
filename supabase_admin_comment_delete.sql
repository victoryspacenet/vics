-- 관리자(운영자)가 커뮤니티 가이드에 맞지 않는 댓글을 삭제할 수 있게 한다.
-- 일반 유저는 본인 댓글만 삭제한다(기존 정책 유지).
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 실행 전에는 관리자 삭제 버튼이 보여도 DB에서 거절될 수 있습니다.

CREATE OR REPLACE FUNCTION public.is_comment_moderator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.admin_operators ao
      ON lower(trim(ao.email)) = lower(trim(p.email))
    WHERE p.id = auth.uid()
      AND ao.status = 'active'
      AND coalesce(trim(p.email), '') <> ''
  );
$$;

REVOKE ALL ON FUNCTION public.is_comment_moderator() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_comment_moderator() TO authenticated;

COMMENT ON FUNCTION public.is_comment_moderator() IS
  '현재 세션이 admin_operators(active) 이면 댓글  моде레이션 삭제 가능';

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can delete any comments" ON public.comments;
CREATE POLICY "Admins can delete any comments"
  ON public.comments
  FOR DELETE
  TO authenticated
  USING (public.is_comment_moderator());
