-- Course completion reviews and recurring learner reminders.

CREATE TABLE IF NOT EXISTS public.course_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT,
  comment TEXT,
  is_approved BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  creator_response TEXT,
  creator_response_at TIMESTAMPTZ,
  helpful_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.course_review_reminders (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  snoozed_until TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, course_id)
);

ALTER TABLE public.course_review_reminders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_review_reminders TO authenticated;

DROP POLICY IF EXISTS "Learners manage their own course review reminders" ON public.course_review_reminders;
CREATE POLICY "Learners manage their own course review reminders"
  ON public.course_review_reminders
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS average_rating DECIMAL(3, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_reviews INTEGER NOT NULL DEFAULT 0;

UPDATE public.courses course
SET average_rating = COALESCE((
      SELECT AVG(review.rating)::DECIMAL(3, 2)
      FROM public.course_reviews review
      WHERE review.course_id = course.id
        AND review.is_approved = TRUE
    ), 0),
    total_reviews = (
      SELECT COUNT(*)
      FROM public.course_reviews review
      WHERE review.course_id = course.id
        AND review.is_approved = TRUE
    );

ALTER TABLE public.course_reviews ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.course_reviews TO anon, authenticated;
GRANT INSERT, UPDATE ON public.course_reviews TO authenticated;

DROP POLICY IF EXISTS "Anyone can view approved course reviews" ON public.course_reviews;
CREATE POLICY "Anyone can view approved course reviews"
  ON public.course_reviews
  FOR SELECT
  USING (is_approved = TRUE);

DROP POLICY IF EXISTS "Learners can view their own course reviews" ON public.course_reviews;
CREATE POLICY "Learners can view their own course reviews"
  ON public.course_reviews
  FOR SELECT
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Learners can submit completed course reviews" ON public.course_reviews;
CREATE POLICY "Learners can submit completed course reviews"
  ON public.course_reviews
  FOR INSERT
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "Learners can edit their own course reviews" ON public.course_reviews;
CREATE POLICY "Learners can edit their own course reviews"
  ON public.course_reviews
  FOR UPDATE
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

CREATE OR REPLACE FUNCTION public.require_completed_course_for_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  lesson_count INTEGER;
  completed_count INTEGER;
BEGIN
  IF NEW.student_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only submit a review for your own account.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.courses course
    WHERE course.id = NEW.course_id
      AND course.creator_id = NEW.student_id
  ) THEN
    RAISE EXCEPTION 'Course creators cannot review their own courses.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.course_enrollments enrollment
    WHERE enrollment.course_id = NEW.course_id
      AND enrollment.student_id = NEW.student_id
      AND enrollment.status IN ('active', 'completed')
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.content_access access
    WHERE access.content_id = NEW.course_id
      AND access.content_type = 'course'
      AND access.user_id = NEW.student_id
  ) THEN
    RAISE EXCEPTION 'You must have access to this course before reviewing it.';
  END IF;

  SELECT COUNT(*)
  INTO lesson_count
  FROM public.course_sections section
  JOIN public.course_lessons lesson ON lesson.section_id = section.id
  WHERE section.course_id = NEW.course_id;

  SELECT COUNT(DISTINCT progress.lesson_id)
  INTO completed_count
  FROM public.course_progress progress
  JOIN public.course_sections section ON section.course_id = progress.course_id
  JOIN public.course_lessons lesson
    ON lesson.section_id = section.id
   AND lesson.id = progress.lesson_id
  WHERE progress.course_id = NEW.course_id
    AND progress.user_id = NEW.student_id
    AND progress.completed = TRUE;

  IF lesson_count = 0 OR completed_count < lesson_count THEN
    RAISE EXCEPTION 'Complete every lesson before reviewing this course.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS require_completed_course_for_review ON public.course_reviews;
CREATE TRIGGER require_completed_course_for_review
  BEFORE INSERT OR UPDATE OF course_id, student_id
  ON public.course_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.require_completed_course_for_review();

CREATE OR REPLACE FUNCTION public.refresh_course_review_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected_course_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    affected_course_id := OLD.course_id;
  ELSE
    affected_course_id := NEW.course_id;
  END IF;

  UPDATE public.courses
  SET average_rating = COALESCE((
        SELECT AVG(review.rating)::DECIMAL(3, 2)
        FROM public.course_reviews review
        WHERE review.course_id = affected_course_id
          AND review.is_approved = TRUE
      ), 0),
      total_reviews = (
        SELECT COUNT(*)
        FROM public.course_reviews review
        WHERE review.course_id = affected_course_id
          AND review.is_approved = TRUE
      )
  WHERE id = affected_course_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS refresh_course_review_rating ON public.course_reviews;
CREATE TRIGGER refresh_course_review_rating
  AFTER INSERT OR UPDATE OR DELETE
  ON public.course_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.refresh_course_review_rating();
