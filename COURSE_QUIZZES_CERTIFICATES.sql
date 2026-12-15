-- Lesson quizzes and completion certificates for the course_lessons player.
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS certificate_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.lesson_quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL UNIQUE REFERENCES public.course_lessons(id) ON DELETE CASCADE,
  is_required BOOLEAN NOT NULL DEFAULT false,
  passing_score INTEGER NOT NULL DEFAULT 70 CHECK (passing_score BETWEEN 1 AND 100),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.lesson_quizzes(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_quiz_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.lesson_quiz_questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL CHECK (length(trim(option_text)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (question_id, id)
);

CREATE TABLE IF NOT EXISTS public.lesson_quiz_answer_keys (
  question_id UUID PRIMARY KEY REFERENCES public.lesson_quiz_questions(id) ON DELETE CASCADE,
  option_id UUID NOT NULL,
  FOREIGN KEY (question_id, option_id)
    REFERENCES public.lesson_quiz_options(question_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.lesson_quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.lesson_quizzes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  passed BOOLEAN NOT NULL,
  answers JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, user_id, attempt_number)
);

ALTER TABLE public.certificates
  ALTER COLUMN enrollment_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS certificates_course_student_unique
  ON public.certificates(course_id, student_id);

CREATE INDEX IF NOT EXISTS lesson_quiz_questions_quiz_order_idx
  ON public.lesson_quiz_questions(quiz_id, sort_order);
CREATE INDEX IF NOT EXISTS lesson_quiz_options_question_order_idx
  ON public.lesson_quiz_options(question_id, sort_order);
CREATE INDEX IF NOT EXISTS lesson_quiz_attempts_user_quiz_idx
  ON public.lesson_quiz_attempts(user_id, quiz_id, attempt_number);

CREATE OR REPLACE FUNCTION public.user_has_course_access(p_course_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.content_access ca
    WHERE ca.user_id = p_user_id
      AND ca.content_id = p_course_id
      AND ca.content_type = 'course'
  ) OR EXISTS (
    SELECT 1
    FROM public.course_enrollments ce
    WHERE ce.student_id = p_user_id
      AND ce.course_id = p_course_id
      AND ce.status IN ('active', 'completed')
  );
END;
$$;

ALTER TABLE public.lesson_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_quiz_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_quiz_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Course owners manage lesson quizzes" ON public.lesson_quizzes;
CREATE POLICY "Course owners manage lesson quizzes" ON public.lesson_quizzes
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.course_lessons lesson
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE lesson.id = lesson_id AND course.creator_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.course_lessons lesson
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE lesson.id = lesson_id AND course.creator_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Learners read accessible lesson quizzes" ON public.lesson_quizzes;
CREATE POLICY "Learners read accessible lesson quizzes" ON public.lesson_quizzes
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.course_lessons lesson
    JOIN public.course_sections section ON section.id = lesson.section_id
    WHERE lesson.id = lesson_id
      AND public.user_has_course_access(section.course_id, auth.uid())
  ));

DROP POLICY IF EXISTS "Course owners manage quiz questions" ON public.lesson_quiz_questions;
CREATE POLICY "Course owners manage quiz questions" ON public.lesson_quiz_questions
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE quiz.id = quiz_id AND course.creator_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE quiz.id = quiz_id AND course.creator_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Learners read accessible quiz questions" ON public.lesson_quiz_questions;
CREATE POLICY "Learners read accessible quiz questions" ON public.lesson_quiz_questions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    WHERE quiz.id = quiz_id
      AND public.user_has_course_access(section.course_id, auth.uid())
  ));

DROP POLICY IF EXISTS "Course owners manage quiz options" ON public.lesson_quiz_options;
CREATE POLICY "Course owners manage quiz options" ON public.lesson_quiz_options
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.lesson_quiz_questions question
    JOIN public.lesson_quizzes quiz ON quiz.id = question.quiz_id
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE question.id = question_id AND course.creator_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.lesson_quiz_questions question
    JOIN public.lesson_quizzes quiz ON quiz.id = question.quiz_id
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE question.id = question_id AND course.creator_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Learners read accessible quiz options" ON public.lesson_quiz_options;
CREATE POLICY "Learners read accessible quiz options" ON public.lesson_quiz_options
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.lesson_quiz_questions question
    JOIN public.lesson_quizzes quiz ON quiz.id = question.quiz_id
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    WHERE question.id = question_id
      AND public.user_has_course_access(section.course_id, auth.uid())
  ));

DROP POLICY IF EXISTS "Course owners manage answer keys" ON public.lesson_quiz_answer_keys;
CREATE POLICY "Course owners manage answer keys" ON public.lesson_quiz_answer_keys
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.lesson_quiz_questions question
    JOIN public.lesson_quizzes quiz ON quiz.id = question.quiz_id
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE question.id = question_id AND course.creator_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.lesson_quiz_questions question
    JOIN public.lesson_quizzes quiz ON quiz.id = question.quiz_id
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE question.id = question_id AND course.creator_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Learners read own quiz attempts" ON public.lesson_quiz_attempts;
CREATE POLICY "Learners read own quiz attempts" ON public.lesson_quiz_attempts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Certificate owner reads own certificates" ON public.certificates;
DROP POLICY IF EXISTS "Anyone can verify certificates" ON public.certificates;
DROP POLICY IF EXISTS "Verify certificates" ON public.certificates;
CREATE POLICY "Certificate owner reads own certificates" ON public.certificates
  FOR SELECT TO authenticated
  USING (student_id = auth.uid());

CREATE OR REPLACE FUNCTION public.issue_course_certificate(p_course_id UUID, p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_certificate_id UUID;
  v_enrollment_id UUID;
  v_total_lessons INTEGER;
  v_completed_lessons INTEGER;
BEGIN
  IF NOT public.user_has_course_access(p_course_id, p_user_id) THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.courses
    WHERE id = p_course_id AND certificate_enabled = true
  ) THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO v_total_lessons
  FROM public.course_sections section
  JOIN public.course_lessons lesson ON lesson.section_id = section.id
  WHERE section.course_id = p_course_id;

  SELECT count(*) INTO v_completed_lessons
  FROM public.course_sections section
  JOIN public.course_lessons lesson ON lesson.section_id = section.id
  JOIN public.course_progress progress ON progress.lesson_id = lesson.id
  WHERE section.course_id = p_course_id
    AND progress.course_id = p_course_id
    AND progress.user_id = p_user_id
    AND progress.completed = true;

  IF v_total_lessons = 0 OR v_completed_lessons <> v_total_lessons THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    WHERE section.course_id = p_course_id
      AND quiz.is_required = true
      AND NOT EXISTS (
        SELECT 1 FROM public.lesson_quiz_attempts attempt
        WHERE attempt.quiz_id = quiz.id
          AND attempt.user_id = p_user_id
          AND attempt.score >= quiz.passing_score
      )
  ) THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_course_id::text || p_user_id::text, 0));
  SELECT id INTO v_certificate_id
  FROM public.certificates
  WHERE course_id = p_course_id AND student_id = p_user_id;
  IF v_certificate_id IS NOT NULL THEN
    RETURN v_certificate_id;
  END IF;

  SELECT id INTO v_enrollment_id
  FROM public.course_enrollments
  WHERE course_id = p_course_id
    AND student_id = p_user_id
    AND status IN ('active', 'completed')
  LIMIT 1;

  INSERT INTO public.certificates (
    enrollment_id, course_id, student_id, certificate_number, verification_code, completion_date, is_verified
  )
  VALUES (
    v_enrollment_id,
    p_course_id,
    p_user_id,
    'CV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    upper(replace(gen_random_uuid()::text, '-', '')),
    CURRENT_DATE,
    true
  )
  RETURNING id INTO v_certificate_id;

  RETURN v_certificate_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_lesson_quiz(p_quiz_id UUID, p_answers JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_quiz public.lesson_quizzes%ROWTYPE;
  v_course_id UUID;
  v_question_count INTEGER;
  v_answer_count INTEGER;
  v_correct_count INTEGER;
  v_attempt_number INTEGER;
  v_score INTEGER;
  v_passed BOOLEAN;
  v_certificate_id UUID;
  v_attempt_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT quiz.* INTO v_quiz
  FROM public.lesson_quizzes quiz
  WHERE quiz.id = p_quiz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quiz not found';
  END IF;

  SELECT section.course_id INTO v_course_id
  FROM public.course_lessons lesson
  JOIN public.course_sections section ON section.id = lesson.section_id
  WHERE lesson.id = v_quiz.lesson_id;
  IF NOT public.user_has_course_access(v_course_id, v_user_id) THEN
    RAISE EXCEPTION 'Course access required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.course_progress progress
    WHERE progress.user_id = v_user_id
      AND progress.course_id = v_course_id
      AND progress.lesson_id = v_quiz.lesson_id
      AND progress.completed = true
  ) THEN
    RAISE EXCEPTION 'Mark this lesson complete before taking its quiz';
  END IF;

  SELECT count(*) INTO v_question_count
  FROM public.lesson_quiz_questions WHERE quiz_id = p_quiz_id;
  IF v_question_count = 0 THEN
    RAISE EXCEPTION 'This quiz has no questions';
  END IF;
  IF jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Quiz answers must be submitted as an object';
  END IF;
  SELECT count(*) INTO v_answer_count FROM jsonb_object_keys(p_answers);
  IF v_answer_count <> v_question_count OR EXISTS (
    SELECT 1
    FROM jsonb_each_text(p_answers) submitted(question_id, option_id)
    LEFT JOIN public.lesson_quiz_questions question
      ON question.id = submitted.question_id::uuid AND question.quiz_id = p_quiz_id
    LEFT JOIN public.lesson_quiz_options option
      ON option.id = submitted.option_id::uuid AND option.question_id = question.id
    WHERE question.id IS NULL OR option.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Answer every question using one of its listed options';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_quiz_id::text || v_user_id::text, 0));
  SELECT count(*) + 1 INTO v_attempt_number
  FROM public.lesson_quiz_attempts
  WHERE quiz_id = p_quiz_id AND user_id = v_user_id;
  IF v_attempt_number > v_quiz.max_attempts THEN
    RAISE EXCEPTION 'You have used all attempts for this quiz';
  END IF;

  SELECT count(*) INTO v_correct_count
  FROM jsonb_each_text(p_answers) submitted(question_id, option_id)
  JOIN public.lesson_quiz_answer_keys answer
    ON answer.question_id = submitted.question_id::uuid
   AND answer.option_id = submitted.option_id::uuid;
  v_score := round(v_correct_count * 100.0 / v_question_count);
  v_passed := v_score >= v_quiz.passing_score;

  INSERT INTO public.lesson_quiz_attempts (
    quiz_id, user_id, attempt_number, score, passed, answers
  )
  VALUES (p_quiz_id, v_user_id, v_attempt_number, v_score, v_passed, p_answers)
  RETURNING id INTO v_attempt_id;

  v_certificate_id := public.issue_course_certificate(v_course_id, v_user_id);
  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'attempt_number', v_attempt_number,
    'score', v_score,
    'passed', v_passed,
    'max_attempts', v_quiz.max_attempts,
    'certificate_id', v_certificate_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_my_course_certificate(p_course_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  RETURN public.issue_course_certificate(p_course_id, auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_lesson_quiz_attempts(p_quiz_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    JOIN public.courses course ON course.id = section.course_id
    WHERE quiz.id = p_quiz_id AND course.creator_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Only the course creator can update this quiz.';
  END IF;

  DELETE FROM public.lesson_quiz_attempts WHERE quiz_id = p_quiz_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_course_certificate(p_certificate_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', certificate.id,
    'certificate_number', certificate.certificate_number,
    'verification_code', certificate.verification_code,
    'completion_date', certificate.completion_date,
    'course_title', course.title,
    'student_name', profile.full_name,
    'creator_id', course.creator_id
  )
  FROM public.certificates certificate
  JOIN public.courses course ON course.id = certificate.course_id
  JOIN public.profiles profile ON profile.user_id = certificate.student_id
  WHERE certificate.id = p_certificate_id
    AND certificate.student_id = auth.uid()
    AND certificate.is_verified = true;
$$;

CREATE OR REPLACE FUNCTION public.verify_course_certificate(p_verification_code TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'certificate_number', certificate.certificate_number,
    'completion_date', certificate.completion_date,
    'course_title', course.title,
    'student_name', profile.full_name,
    'is_valid', certificate.is_verified
  )
  FROM public.certificates certificate
  JOIN public.courses course ON course.id = certificate.course_id
  JOIN public.profiles profile ON profile.user_id = certificate.student_id
  WHERE upper(certificate.verification_code) = upper(p_verification_code);
$$;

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
    SELECT 1 FROM public.courses course
    WHERE course.id = NEW.course_id AND course.creator_id = NEW.student_id
  ) THEN
    RAISE EXCEPTION 'Course creators cannot review their own courses.';
  END IF;

  IF NOT public.user_has_course_access(NEW.course_id, NEW.student_id) THEN
    RAISE EXCEPTION 'You must have access to this course before reviewing it.';
  END IF;

  SELECT COUNT(*) INTO lesson_count
  FROM public.course_sections section
  JOIN public.course_lessons lesson ON lesson.section_id = section.id
  WHERE section.course_id = NEW.course_id;

  SELECT COUNT(DISTINCT progress.lesson_id) INTO completed_count
  FROM public.course_progress progress
  JOIN public.course_sections section ON section.course_id = progress.course_id
  JOIN public.course_lessons lesson
    ON lesson.section_id = section.id AND lesson.id = progress.lesson_id
  WHERE progress.course_id = NEW.course_id
    AND progress.user_id = NEW.student_id
    AND progress.completed = true;

  IF lesson_count = 0 OR completed_count < lesson_count THEN
    RAISE EXCEPTION 'Complete every lesson before reviewing this course.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.lesson_quizzes quiz
    JOIN public.course_lessons lesson ON lesson.id = quiz.lesson_id
    JOIN public.course_sections section ON section.id = lesson.section_id
    WHERE section.course_id = NEW.course_id
      AND quiz.is_required = true
      AND NOT EXISTS (
        SELECT 1 FROM public.lesson_quiz_attempts attempt
        WHERE attempt.quiz_id = quiz.id
          AND attempt.user_id = NEW.student_id
          AND attempt.score >= quiz.passing_score
      )
  ) THEN
    RAISE EXCEPTION 'Pass every required lesson quiz before reviewing this course.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.user_has_course_access(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.issue_course_certificate(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_lesson_quiz(UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.issue_my_course_certificate(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_lesson_quiz_attempts(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_course_certificate(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_course_certificate(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_lesson_quiz(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_course_access(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_my_course_certificate(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_lesson_quiz_attempts(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_course_certificate(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_course_certificate(TEXT) TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_quizzes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_quiz_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_quiz_options TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_quiz_answer_keys TO authenticated;
GRANT SELECT ON public.lesson_quiz_attempts TO authenticated;
GRANT SELECT ON public.certificates TO authenticated;
