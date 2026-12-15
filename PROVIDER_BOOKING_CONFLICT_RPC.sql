CREATE OR REPLACE FUNCTION public.provider_booking_conflict(
  p_provider_id UUID,
  p_scheduled_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE lower(COALESCE(b.status, '')) IN ('pending', 'confirmed')
      AND b.scheduled_at IS NOT NULL
      AND (
        b.provider_id = p_provider_id
        OR b.coach_id = p_provider_id
        OR b.therapist_id = p_provider_id
        OR EXISTS (
          SELECT 1
          FROM public.coach_profiles cp
          WHERE cp.id = b.coach_id
            AND cp.user_id = p_provider_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.therapist_profiles tp
          WHERE tp.id = b.therapist_id
            AND tp.user_id = p_provider_id
        )
      )
      AND tstzrange(
        b.scheduled_at,
        b.scheduled_at + make_interval(mins => GREATEST(COALESCE(b.duration, 60), 30)),
        '[)'
      ) && tstzrange(
        p_scheduled_at,
        p_scheduled_at + INTERVAL '60 minutes',
        '[)'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.provider_booking_conflict(UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_booking_conflict(UUID, TIMESTAMPTZ) TO authenticated;

NOTIFY pgrst, 'reload schema';
