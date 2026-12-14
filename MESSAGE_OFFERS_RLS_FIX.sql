ALTER TABLE public.message_offers ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.message_offers TO authenticated;
REVOKE UPDATE ON public.message_offers FROM authenticated;
GRANT UPDATE (status, updated_at) ON public.message_offers TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_user_provider()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('coach', 'therapist')
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_provider() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_provider() TO authenticated;

CREATE OR REPLACE FUNCTION public.has_message_exchange_with(other_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.messages
    WHERE (sender_id = auth.uid() AND receiver_id = other_user_id)
       OR (sender_id = other_user_id AND receiver_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.has_message_exchange_with(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_message_exchange_with(uuid) TO authenticated;

DROP POLICY IF EXISTS "Participants can view message offers" ON public.message_offers;
CREATE POLICY "Participants can view message offers" ON public.message_offers
  FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid());

DROP POLICY IF EXISTS "Providers can create own message offers" ON public.message_offers;
CREATE POLICY "Providers can create own message offers" ON public.message_offers
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND receiver_id <> auth.uid()
    AND public.is_current_user_provider()
    AND public.has_message_exchange_with(receiver_id)
  );

DROP POLICY IF EXISTS "Recipients can respond to pending offers" ON public.message_offers;
CREATE POLICY "Recipients can respond to pending offers" ON public.message_offers
  FOR UPDATE TO authenticated
  USING (receiver_id = auth.uid() AND status = 'pending')
  WITH CHECK (
    receiver_id = auth.uid()
    AND status IN ('accepted', 'declined')
  );