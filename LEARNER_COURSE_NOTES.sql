CREATE TABLE IF NOT EXISTS public.learner_course_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.course_lessons(id) ON DELETE CASCADE,
  note_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learner_course_notes_user_lesson_key UNIQUE (user_id, lesson_id)
);

ALTER TABLE public.learner_course_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners view own course notes" ON public.learner_course_notes;
CREATE POLICY "Learners view own course notes" ON public.learner_course_notes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners create own course notes" ON public.learner_course_notes;
CREATE POLICY "Learners create own course notes" ON public.learner_course_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.content_access ca
        WHERE ca.user_id = auth.uid()
          AND ca.content_id = course_id
          AND ca.content_type = 'course'
      )
      OR EXISTS (
        SELECT 1
        FROM public.course_enrollments ce
        WHERE ce.student_id = auth.uid()
          AND ce.course_id = course_id
          AND ce.status IN ('active', 'completed')
      )
    )
  );

DROP POLICY IF EXISTS "Learners update own course notes" ON public.learner_course_notes;
CREATE POLICY "Learners update own course notes" ON public.learner_course_notes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners delete own course notes" ON public.learner_course_notes;
CREATE POLICY "Learners delete own course notes" ON public.learner_course_notes
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.learner_course_notes TO authenticated;
