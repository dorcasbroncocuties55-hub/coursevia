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
ALTER TABLE public.coach_availability ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "Learners update own bookings" ON public.bookings;
CREATE POLICY "Learners update own bookings" ON public.bookings
  FOR UPDATE TO authenticated
  USING (learner_id = auth.uid())
  WITH CHECK (learner_id = auth.uid());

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

DROP POLICY IF EXISTS "Learners view coach availability" ON public.coach_availability;
DROP POLICY IF EXISTS "Anyone can view available coach hours" ON public.coach_availability;
CREATE POLICY "Anyone can view available coach hours" ON public.coach_availability
  FOR SELECT TO authenticated, anon
  USING (is_available = true);

DROP POLICY IF EXISTS "Coaches manage own availability" ON public.coach_availability;
CREATE POLICY "Coaches manage own availability" ON public.coach_availability
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.coach_profiles
      WHERE coach_profiles.id = coach_availability.coach_id
        AND coach_profiles.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.coach_profiles
      WHERE coach_profiles.id = coach_availability.coach_id
        AND coach_profiles.user_id = auth.uid()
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

CREATE OR REPLACE FUNCTION public.notify_learner_booking_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  provider_user_id uuid;
  previous_time text;
  updated_time text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'cancelled' THEN
    SELECT user_id INTO provider_user_id
    FROM public.coach_profiles
    WHERE id = NEW.coach_id;

    INSERT INTO public.notifications (user_id, type, title, message, link, is_read)
    VALUES (
      NEW.learner_id,
      'booking_cancelled',
      'Session cancelled',
      'Your coaching session has been cancelled.',
      '/dashboard/bookings',
      false
    );

    IF provider_user_id IS NOT NULL AND provider_user_id <> NEW.learner_id THEN
      INSERT INTO public.notifications (user_id, type, title, message, link, is_read)
      VALUES (
        provider_user_id,
        'booking_cancelled',
        'Booking cancelled',
        'A learner cancelled a coaching session.',
        '/coach/bookings',
        false
      );
    END IF;
  ELSIF NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    SELECT user_id INTO provider_user_id
    FROM public.coach_profiles
    WHERE id = NEW.coach_id;

    previous_time := to_char(OLD.scheduled_at, 'FMDay, FMMonth DD at HH12:MI AM');
    updated_time := to_char(NEW.scheduled_at, 'FMDay, FMMonth DD at HH12:MI AM');

    INSERT INTO public.notifications (user_id, type, title, message, link, is_read)
    VALUES (
      NEW.learner_id,
      'booking_rescheduled',
      'Session rescheduled',
      'Your session was moved from ' || previous_time || ' to ' || updated_time || '.',
      '/dashboard/bookings',
      false
    );

    IF provider_user_id IS NOT NULL AND provider_user_id <> NEW.learner_id THEN
      INSERT INTO public.notifications (user_id, type, title, message, link, is_read)
      VALUES (
        provider_user_id,
        'booking_rescheduled',
        'Booking rescheduled',
        'A learner moved a session from ' || previous_time || ' to ' || updated_time || '.',
        '/coach/bookings',
        false
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_learner_booking_changes ON public.bookings;
CREATE TRIGGER notify_learner_booking_changes
  AFTER UPDATE OF status, scheduled_at ON public.bookings
  FOR EACH ROW
  WHEN (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
  )
  EXECUTE FUNCTION public.notify_learner_booking_changes();

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS conversation_id text;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type varchar(20) DEFAULT 'text';

ALTER TABLE public.messages
  ALTER COLUMN conversation_id TYPE text USING conversation_id::text;

UPDATE public.messages
SET conversation_id = LEAST(sender_id::text, receiver_id::text)
  || '_' || GREATEST(sender_id::text, receiver_id::text)
WHERE conversation_id IS NULL
  AND sender_id IS NOT NULL
  AND receiver_id IS NOT NULL;

DO $$
BEGIN
  IF to_regclass('public.course_messages') IS NOT NULL THEN
    EXECUTE $migrate$
      INSERT INTO public.messages (
        id,
        sender_id,
        receiver_id,
        content,
        is_read,
        created_at,
        message_type,
        conversation_id
      )
      SELECT
        cm.id,
        cm.sender_id,
        cm.recipient_id,
        cm.content,
        (coalesce(cm.is_read, false) OR cm.read_at IS NOT NULL),
        coalesce(cm.created_at, now()),
        'text',
        LEAST(cm.sender_id::text, cm.recipient_id::text)
          || '_' || GREATEST(cm.sender_id::text, cm.recipient_id::text)
      FROM public.course_messages AS cm
      WHERE cm.sender_id IS NOT NULL
        AND cm.recipient_id IS NOT NULL
        AND cm.content IS NOT NULL
      ON CONFLICT (id) DO NOTHING
    $migrate$;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS messages_conversation_created_at_idx
  ON public.messages (conversation_id, created_at);

DROP POLICY IF EXISTS "Recipients mark messages as read" ON public.messages;
CREATE POLICY "Recipients mark messages as read" ON public.messages
  FOR UPDATE TO authenticated
  USING (receiver_id = auth.uid())
  WITH CHECK (receiver_id = auth.uid());

CREATE OR REPLACE FUNCTION public.reject_message_contact_details()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  normalized_content text;
BEGIN
  normalized_content := lower(coalesce(NEW.content, ''));
  normalized_content := regexp_replace(
    normalized_content,
    '[[:space:]]*(\[at\]|\(at\))[[:space:]]*',
    '@',
    'g'
  );
  normalized_content := regexp_replace(
    normalized_content,
    '[[:space:]]*(\[dot\]|\(dot\))[[:space:]]*',
    '.',
    'g'
  );

  IF normalized_content ~ '(^|[^[:alnum:]._%+-])[[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}([^[:alnum:]-]|$)'
    OR normalized_content ~ '(^|[[:space:]])(https?://|www\.)[^[:space:]]+'
    OR normalized_content ~ '(^|[^[:alnum:]-])[[:alnum:]-]+(\.[[:alnum:]-]+)*\.(com|net|org|io|co|edu|gov|app|dev|me|info|biz|uk|ca|au|us|ai|design|studio)(/[^[:space:]]*)?([^[:alnum:]-]|$)'
    OR normalized_content ~ '(^|[^[:alnum:]])\+?[0-9]([[:space:]().-]*[0-9]){7,14}([^[:alnum:]]|$)'
  THEN
    RAISE EXCEPTION 'Please keep conversations on Coursevia. Links, email addresses, and phone numbers are not allowed in messages.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reject_message_contact_details ON public.messages;
CREATE TRIGGER reject_message_contact_details
  BEFORE INSERT OR UPDATE OF content ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_message_contact_details();

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners view own subscriptions" ON public.subscriptions;
CREATE POLICY "Learners view own subscriptions" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.cancel_subscription_at_period_end(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  subscription_id uuid;
BEGIN
  IF auth.uid() IS NULL
    OR (
      auth.uid() <> p_user_id
      AND NOT public.has_role(auth.uid(), 'admin')
    )
  THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  SELECT id INTO subscription_id
  FROM public.subscriptions
  WHERE user_id = p_user_id AND status = 'active'
  ORDER BY created_at DESC
  LIMIT 1;

  IF subscription_id IS NULL THEN
    RAISE EXCEPTION 'No active subscription found';
  END IF;

  UPDATE public.subscriptions
  SET cancel_at_period_end = true, cancelled_at = now()
  WHERE id = subscription_id;

  RETURN jsonb_build_object('ok', true, 'subscription_id', subscription_id);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_subscription_at_period_end(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_subscription_at_period_end(uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.learner_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email_notifications boolean NOT NULL DEFAULT true,
  sms_alerts boolean NOT NULL DEFAULT false,
  marketing_emails boolean NOT NULL DEFAULT false,
  session_reminders boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.learner_notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners view own notification preferences" ON public.learner_notification_preferences;
CREATE POLICY "Learners view own notification preferences" ON public.learner_notification_preferences
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners create own notification preferences" ON public.learner_notification_preferences;
CREATE POLICY "Learners create own notification preferences" ON public.learner_notification_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners update own notification preferences" ON public.learner_notification_preferences;
CREATE POLICY "Learners update own notification preferences" ON public.learner_notification_preferences
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.content_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners view own course access" ON public.content_access;
CREATE POLICY "Learners view own course access" ON public.content_access
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
GRANT SELECT ON public.content_access TO authenticated;

ALTER TABLE public.course_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners manage own course progress" ON public.course_progress;
CREATE POLICY "Learners manage own course progress" ON public.course_progress
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_progress TO authenticated;

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners view own dashboard certificates" ON public.certificates;
CREATE POLICY "Learners view own dashboard certificates" ON public.certificates
  FOR SELECT TO authenticated
  USING (student_id = auth.uid());
GRANT SELECT ON public.certificates TO authenticated;
