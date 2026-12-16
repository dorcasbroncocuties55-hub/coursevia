-- Align course creation and learner playback with the current application schema.
-- Safe to apply after earlier creator portal migrations.

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS creator_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
DROP POLICY IF EXISTS "Categories are publicly readable" ON public.categories;
CREATE POLICY "Categories are publicly readable" ON public.categories
  FOR SELECT TO anon, authenticated
  USING (true);
GRANT SELECT ON public.categories TO anon, authenticated;

DROP POLICY IF EXISTS "Creators create their own course categories" ON public.categories;
CREATE POLICY "Creators create their own course categories" ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (
    creator_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'creator'
    )
  );
GRANT INSERT ON public.categories TO authenticated;

DROP POLICY IF EXISTS "Creators delete their own course categories" ON public.categories;
CREATE POLICY "Creators delete their own course categories" ON public.categories
  FOR DELETE TO authenticated
  USING (
    creator_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'creator'
    )
  );
GRANT DELETE ON public.categories TO authenticated;

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.categories(id),
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

ALTER TABLE public.course_sections
  ADD COLUMN IF NOT EXISTS sort_order INTEGER;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'course_sections'
      AND column_name = 'order_index'
  ) THEN
    EXECUTE 'UPDATE public.course_sections SET sort_order = order_index WHERE sort_order IS NULL';
  END IF;
END;
$$;

UPDATE public.course_sections SET sort_order = 0 WHERE sort_order IS NULL;
ALTER TABLE public.course_sections ALTER COLUMN sort_order SET DEFAULT 0;

UPDATE public.courses courses
SET category_id = categories.id
FROM public.categories categories
WHERE courses.category_id IS NULL
  AND courses.category IS NOT NULL
  AND lower(courses.category) = lower(categories.name);

CREATE TABLE IF NOT EXISTS public.course_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES public.course_sections(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  video_url TEXT,
  duration_seconds INTEGER,
  sort_order INTEGER DEFAULT 0,
  is_preview BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF to_regclass('public.lessons') IS NOT NULL THEN
    EXECUTE $migration$
      INSERT INTO public.course_lessons (
        id, section_id, title, description, video_url, duration_seconds, sort_order, is_preview
      )
      SELECT
        lessons.id,
        lessons.section_id,
        lessons.title,
        CASE
          WHEN lessons.content_type = 'article' AND lessons.description IS NULL THEN lessons.content_url
          ELSE lessons.description
        END,
        CASE WHEN lessons.content_type = 'video' THEN lessons.content_url ELSE NULL END,
        lessons.video_duration_seconds,
        lessons.order_index,
        lessons.is_preview
      FROM public.lessons lessons
      WHERE lessons.section_id IS NOT NULL
      ON CONFLICT (id) DO NOTHING
    $migration$;
  END IF;
END;
$$;

ALTER TABLE public.course_lessons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published course lessons are viewable" ON public.course_lessons;
CREATE POLICY "Published course lessons are viewable" ON public.course_lessons
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.course_sections sections
      JOIN public.courses courses ON courses.id = sections.course_id
      WHERE sections.id = course_lessons.section_id
        AND (courses.status = 'published' OR courses.creator_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Creators manage their course lessons" ON public.course_lessons;
CREATE POLICY "Creators manage their course lessons" ON public.course_lessons
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.course_sections sections
      JOIN public.courses courses ON courses.id = sections.course_id
      WHERE sections.id = course_lessons.section_id
        AND courses.creator_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.course_sections sections
      JOIN public.courses courses ON courses.id = sections.course_id
      WHERE sections.id = course_lessons.section_id
        AND courses.creator_id = auth.uid()
    )
  );

GRANT SELECT ON public.course_lessons TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.course_lessons TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('course-thumbnails', 'course-thumbnails', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('course-videos', 'course-videos', false, 524288000, ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public course thumbnails are viewable" ON storage.objects;
CREATE POLICY "Public course thumbnails are viewable" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'course-thumbnails');

DROP POLICY IF EXISTS "Creators upload course thumbnails" ON storage.objects;
CREATE POLICY "Creators upload course thumbnails" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'course-thumbnails'
    AND EXISTS (
      SELECT 1 FROM public.courses
      WHERE courses.id::TEXT = split_part(name, '/', 1)
        AND courses.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Creators update course thumbnails" ON storage.objects;
CREATE POLICY "Creators update course thumbnails" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'course-thumbnails'
    AND EXISTS (
      SELECT 1 FROM public.courses
      WHERE courses.id::TEXT = split_part(name, '/', 1)
        AND courses.creator_id = auth.uid()
    )
  )
  WITH CHECK (
    bucket_id = 'course-thumbnails'
    AND EXISTS (
      SELECT 1 FROM public.courses
      WHERE courses.id::TEXT = split_part(name, '/', 1)
        AND courses.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Creators delete course thumbnails" ON storage.objects;
CREATE POLICY "Creators delete course thumbnails" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'course-thumbnails'
    AND EXISTS (
      SELECT 1 FROM public.courses
      WHERE courses.id::TEXT = split_part(name, '/', 1)
        AND courses.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Creators and enrolled learners read course videos" ON storage.objects;
CREATE POLICY "Creators and enrolled learners read course videos" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'course-videos'
    AND (
      split_part(name, '/', 1) = auth.uid()::TEXT
      OR EXISTS (
        SELECT 1
        FROM public.course_lessons lessons
        JOIN public.course_sections sections ON sections.id = lessons.section_id
        WHERE lessons.id::TEXT = split_part(name, '/', 2)
          AND (
            EXISTS (
              SELECT 1 FROM public.content_access access
              WHERE access.user_id = auth.uid()
                AND access.content_id = sections.course_id
                AND access.content_type = 'course'
            )
            OR EXISTS (
              SELECT 1 FROM public.course_enrollments enrollments
              WHERE enrollments.student_id = auth.uid()
                AND enrollments.course_id = sections.course_id
                AND enrollments.status IN ('active', 'completed')
            )
          )
      )
    )
  );

DROP POLICY IF EXISTS "Creators upload their course videos" ON storage.objects;
CREATE POLICY "Creators upload their course videos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'course-videos'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "Creators update their course videos" ON storage.objects;
CREATE POLICY "Creators update their course videos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'course-videos'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
  )
  WITH CHECK (
    bucket_id = 'course-videos'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "Creators delete their course videos" ON storage.objects;
CREATE POLICY "Creators delete their course videos" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'course-videos'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
  );
