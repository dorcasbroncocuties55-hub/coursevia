ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS offer_id uuid;

CREATE INDEX IF NOT EXISTS messages_offer_id_idx
  ON public.messages (offer_id)
  WHERE offer_id IS NOT NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS message_offer_id uuid
  REFERENCES public.message_offers(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS custom_offer_id uuid
  REFERENCES public.custom_offers(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS offer_title text,
  ADD COLUMN IF NOT EXISTS offer_description text,
  ADD COLUMN IF NOT EXISTS offer_price numeric(10,2);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_message_offer_id_idx
  ON public.bookings (message_offer_id)
  WHERE message_offer_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_custom_offer_id_idx
  ON public.bookings (custom_offer_id)
  WHERE custom_offer_id IS NOT NULL;
