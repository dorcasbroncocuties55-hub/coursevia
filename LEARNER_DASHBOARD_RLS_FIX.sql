ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own enrollments" ON public.course_enrollments;
CREATE POLICY "Students view own enrollments" ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Students manage own progress" ON public.lesson_progress;
CREATE POLICY "Students manage own progress" ON public.lesson_progress
  FOR ALL TO authenticated
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "Learners view own bookings" ON public.bookings;
CREATE POLICY "Learners view own bookings" ON public.bookings
  FOR SELECT TO authenticated
  USING (learner_id = auth.uid());

DROP POLICY IF EXISTS "Learners view own payments" ON public.payments;
CREATE POLICY "Learners view own payments" ON public.payments
  FOR SELECT TO authenticated
  USING (payer_id = auth.uid());
