ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "Creators view own courses" ON public.courses;
CREATE POLICY "Creators view own courses" ON public.courses
  FOR ALL TO authenticated
  USING (creator_id = auth.uid())
  WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "Creators view course enrollments" ON public.course_enrollments;
CREATE POLICY "Creators view course enrollments" ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses
      WHERE courses.id = course_enrollments.course_id
        AND courses.creator_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Providers view own wallet" ON public.wallets;
CREATE POLICY "Providers view own wallet" ON public.wallets
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users view own messages" ON public.messages;
CREATE POLICY "Users view own messages" ON public.messages
  FOR ALL TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid())
  WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "Coaches view own profile" ON public.coach_profiles;
CREATE POLICY "Coaches view own profile" ON public.coach_profiles
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners view booked coach profiles" ON public.coach_profiles;
CREATE POLICY "Learners view booked coach profiles" ON public.coach_profiles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings
      WHERE bookings.coach_id = coach_profiles.id
        AND bookings.learner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Anyone can view published courses" ON public.courses;
CREATE POLICY "Anyone can view published courses" ON public.courses
  FOR SELECT TO authenticated, anon
  USING (status = 'published');

DROP POLICY IF EXISTS "Students can view lessons" ON public.lessons;
CREATE POLICY "Students can view lessons" ON public.lessons
  FOR SELECT TO authenticated
  USING (
    is_preview = true
    OR EXISTS (
      SELECT 1 FROM public.course_enrollments
      WHERE course_enrollments.course_id = lessons.course_id
        AND course_enrollments.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Learners can view coach services" ON public.coach_services;
CREATE POLICY "Learners can view coach services" ON public.coach_services
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Providers view own coach bookings" ON public.bookings;
CREATE POLICY "Providers view own coach bookings" ON public.bookings
  FOR ALL TO authenticated
  USING (
    coach_id = auth.uid()
    OR learner_id = auth.uid()
  )
  WITH CHECK (
    coach_id = auth.uid()
    OR learner_id = auth.uid()
  );
