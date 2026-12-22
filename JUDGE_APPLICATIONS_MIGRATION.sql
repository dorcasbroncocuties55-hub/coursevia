-- Judge application and invitation-only activation support.
-- Run after COURT_ROOM_MIGRATION.sql, COURT_ROOM_FIX.sql, and
-- JUDGES_TABLE_EXTENDED.sql if that optional migration was used.

DROP INDEX IF EXISTS public.judges_bar_number_idx;
ALTER TABLE public.judges DROP COLUMN IF EXISTS bar_number;

ALTER TABLE public.judges
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS timezone text,
  ADD COLUMN IF NOT EXISTS years_experience integer,
  ADD COLUMN IF NOT EXISTS professional_background text,
  ADD COLUMN IF NOT EXISTS confidentiality_accepted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS impartiality_accepted boolean NOT NULL DEFAULT false;

ALTER TABLE public.judges DROP CONSTRAINT IF EXISTS judges_rank_check;
ALTER TABLE public.judges DROP COLUMN IF EXISTS rank;

ALTER TABLE public.judges DROP CONSTRAINT IF EXISTS judges_status_check;
ALTER TABLE public.judges
  ADD CONSTRAINT judges_status_check
  CHECK (status IN ('pending', 'active', 'suspended', 'inactive', 'rejected'));

ALTER TABLE public.judges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public judge signup" ON public.judges;
DROP POLICY IF EXISTS "Allow public judge applications" ON public.judges;
REVOKE INSERT ON public.judges FROM anon, authenticated;

DROP POLICY IF EXISTS "Judges can view own profile" ON public.judges;
CREATE POLICY "Judges can view own profile" ON public.judges
  FOR SELECT TO authenticated
  USING (
    status = 'active'
    AND lower(email) = lower(auth.jwt() ->> 'email')
  );

DROP POLICY IF EXISTS "Judges can update own profile" ON public.judges;

NOTIFY pgrst, 'reload schema';
