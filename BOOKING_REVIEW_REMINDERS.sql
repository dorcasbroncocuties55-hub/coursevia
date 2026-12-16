-- Let learners review completed coaching bookings and snooze review prompts.

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.bookings(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_booking_reviewer_unique
  ON public.reviews (booking_id, reviewer_id);

CREATE OR REPLACE FUNCTION public.validate_completed_booking_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  booking_learner_id UUID;
  booking_status TEXT;
  booking_coach_id UUID;
BEGIN
  IF NEW.booking_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.reviewer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only review a booking from your own account.';
  END IF;

  IF NEW.rating < 1 OR NEW.rating > 5 THEN
    RAISE EXCEPTION 'A booking rating must be between 1 and 5.';
  END IF;

  SELECT learner_id, status, coach_id
  INTO booking_learner_id, booking_status, booking_coach_id
  FROM public.bookings
  WHERE id = NEW.booking_id;

  IF NOT FOUND OR booking_learner_id IS DISTINCT FROM NEW.reviewer_id THEN
    RAISE EXCEPTION 'This booking does not belong to you.';
  END IF;

  IF booking_status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'You can review a booking after it has been completed.';
  END IF;

  IF NEW.reviewable_type IS DISTINCT FROM 'coach'
    OR NEW.reviewable_id IS DISTINCT FROM booking_coach_id THEN
    RAISE EXCEPTION 'This review does not match the coach for the booking.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_completed_booking_review ON public.reviews;
CREATE TRIGGER validate_completed_booking_review
  BEFORE INSERT OR UPDATE OF booking_id, reviewer_id, reviewable_id, reviewable_type
  ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_completed_booking_review();

CREATE OR REPLACE FUNCTION public.refresh_coach_booking_review_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected_coach_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    affected_coach_id := OLD.reviewable_id;
  ELSE
    affected_coach_id := NEW.reviewable_id;
  END IF;

  IF (TG_OP = 'DELETE' AND OLD.reviewable_type = 'coach')
    OR (TG_OP <> 'DELETE' AND NEW.reviewable_type = 'coach') THEN
    UPDATE public.coach_profiles
    SET rating = COALESCE((
          SELECT AVG(review.rating)::DECIMAL(3, 2)
          FROM public.reviews review
          WHERE review.reviewable_id = affected_coach_id
            AND review.reviewable_type = 'coach'
        ), 0),
        total_reviews = (
          SELECT COUNT(*)
          FROM public.reviews review
          WHERE review.reviewable_id = affected_coach_id
            AND review.reviewable_type = 'coach'
        )
    WHERE id = affected_coach_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS refresh_coach_booking_review_rating ON public.reviews;
CREATE TRIGGER refresh_coach_booking_review_rating
  AFTER INSERT OR UPDATE OR DELETE
  ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.refresh_coach_booking_review_rating();

UPDATE public.coach_profiles coach
SET rating = COALESCE((
      SELECT AVG(review.rating)::DECIMAL(3, 2)
      FROM public.reviews review
      WHERE review.reviewable_id = coach.id
        AND review.reviewable_type = 'coach'
    ), 0),
    total_reviews = (
      SELECT COUNT(*)
      FROM public.reviews review
      WHERE review.reviewable_id = coach.id
        AND review.reviewable_type = 'coach'
    );

CREATE TABLE IF NOT EXISTS public.booking_review_reminders (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  snoozed_until TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, booking_id)
);

ALTER TABLE public.booking_review_reminders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.booking_review_reminders
  TO authenticated;

DROP POLICY IF EXISTS "Learners manage their own booking review reminders"
  ON public.booking_review_reminders;
CREATE POLICY "Learners manage their own booking review reminders"
  ON public.booking_review_reminders
  FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.bookings booking
      WHERE booking.id = booking_review_reminders.booking_id
        AND booking.learner_id = auth.uid()
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.bookings booking
      WHERE booking.id = booking_review_reminders.booking_id
        AND booking.learner_id = auth.uid()
    )
  );

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.reviews TO authenticated;
GRANT SELECT ON public.reviews TO anon;

DROP POLICY IF EXISTS "Anyone can view coach reviews"
  ON public.reviews;
CREATE POLICY "Anyone can view coach reviews"
  ON public.reviews
  FOR SELECT
  TO anon, authenticated
  USING (reviewable_type = 'coach');

DROP POLICY IF EXISTS "Learners view their own booking reviews"
  ON public.reviews;
CREATE POLICY "Learners view their own booking reviews"
  ON public.reviews
  FOR SELECT
  TO authenticated
  USING (reviewer_id = auth.uid() AND booking_id IS NOT NULL);

DROP POLICY IF EXISTS "Learners submit reviews for completed bookings"
  ON public.reviews;
CREATE POLICY "Learners submit reviews for completed bookings"
  ON public.reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND booking_id IS NOT NULL
  );

DROP POLICY IF EXISTS "Learners update their booking reviews"
  ON public.reviews;
CREATE POLICY "Learners update their booking reviews"
  ON public.reviews
  FOR UPDATE
  TO authenticated
  USING (reviewer_id = auth.uid() AND booking_id IS NOT NULL)
  WITH CHECK (reviewer_id = auth.uid() AND booking_id IS NOT NULL);
