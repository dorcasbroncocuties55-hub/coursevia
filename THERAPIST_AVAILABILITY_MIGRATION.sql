CREATE TABLE IF NOT EXISTS public.therapist_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id UUID NOT NULL REFERENCES public.therapist_profiles(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT therapist_availability_valid_time CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_therapist_availability_provider_day
  ON public.therapist_availability (therapist_id, day_of_week)
  WHERE is_available = true;

ALTER TABLE public.therapist_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view available therapist hours" ON public.therapist_availability;
CREATE POLICY "Anyone can view available therapist hours"
  ON public.therapist_availability
  FOR SELECT TO anon, authenticated
  USING (is_available = true);

DROP POLICY IF EXISTS "Therapists manage own availability" ON public.therapist_availability;
CREATE POLICY "Therapists manage own availability"
  ON public.therapist_availability
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.therapist_profiles tp
      WHERE tp.id = therapist_availability.therapist_id
        AND tp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.therapist_profiles tp
      WHERE tp.id = therapist_availability.therapist_id
        AND tp.user_id = auth.uid()
    )
  );

GRANT SELECT ON public.therapist_availability TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.therapist_availability TO authenticated;

NOTIFY pgrst, 'reload schema';
