-- 매치업 댓글 좋아요
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- 실행 전에는 댓글 좋아요가 저장되지 않고, 진영별 좋아요 1위 고정도 나타나지 않습니다.

CREATE TABLE IF NOT EXISTS public.comment_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS comment_likes_comment_id_idx
  ON public.comment_likes (comment_id);

CREATE INDEX IF NOT EXISTS comment_likes_user_id_idx
  ON public.comment_likes (user_id);

COMMENT ON TABLE public.comment_likes IS
  '매치업 댓글 좋아요. 한 사람이 같은 댓글에 한 번만 누를 수 있다.';

ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Comment likes are viewable by everyone" ON public.comment_likes;
CREATE POLICY "Comment likes are viewable by everyone"
  ON public.comment_likes FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can like comments" ON public.comment_likes;
CREATE POLICY "Authenticated users can like comments"
  ON public.comment_likes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can unlike own comment likes" ON public.comment_likes;
CREATE POLICY "Users can unlike own comment likes"
  ON public.comment_likes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.comment_likes FROM PUBLIC;
GRANT SELECT ON TABLE public.comment_likes TO anon, authenticated;
GRANT INSERT, DELETE ON TABLE public.comment_likes TO authenticated;
GRANT ALL ON TABLE public.comment_likes TO service_role;
