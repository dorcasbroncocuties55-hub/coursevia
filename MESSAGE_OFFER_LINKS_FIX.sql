ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS offer_id uuid;

CREATE INDEX IF NOT EXISTS messages_offer_id_idx
  ON public.messages (offer_id)
  WHERE offer_id IS NOT NULL;
