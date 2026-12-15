-- Run in Supabase after PLATFORM_RULES_MIGRATION.sql.
-- Creator course/video proceeds are withdrawable immediately; provider booking
-- earnings retain their existing pending release period.

CREATE OR REPLACE FUNCTION public.split_payment_commission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type               text;
  v_amount             numeric;
  v_admin_share        numeric;
  v_provider_share     numeric;
  v_fee_rate           numeric := 0.05;
  v_hold_days          integer := 8;
  v_admin_user_id      uuid;
  v_admin_wallet_id    uuid;
  v_provider_user_id   uuid;
  v_provider_wallet_id uuid;
  v_content_id         text;
  v_is_creator_sale    boolean := false;
  v_wallet             public.wallets%ROWTYPE;
BEGIN
  v_type := lower(COALESCE(NEW.payment_type, ''));
  IF v_type NOT IN ('booking', 'video', 'course') THEN RETURN NEW; END IF;
  IF NEW.status <> 'success' OR OLD.status = 'success' THEN RETURN NEW; END IF;

  -- The backend settles these payments directly and sets this flag before
  -- changing status, so the trigger must not credit the same payment twice.
  IF COALESCE(NEW.commission_settled, false) THEN RETURN NEW; END IF;

  v_amount := COALESCE(NEW.amount, 0);
  IF v_amount <= 0 THEN RETURN NEW; END IF;

  SELECT COALESCE(value::numeric, 0.05) INTO v_fee_rate
  FROM public.platform_settings WHERE key = 'platform_fee_rate';
  SELECT COALESCE(value::integer, 8) INTO v_hold_days
  FROM public.platform_settings WHERE key = 'escrow_hold_days';

  v_admin_share := ROUND(v_amount * v_fee_rate, 2);
  v_provider_share := v_amount - v_admin_share;
  v_content_id := regexp_replace(COALESCE(NEW.admin_notes, ''), '^.*content_id:', '');
  IF v_content_id = '' THEN v_content_id := NULL; END IF;

  SELECT user_id INTO v_admin_user_id
  FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF v_admin_user_id IS NOT NULL THEN
    INSERT INTO public.wallets (user_id, currency, balance, pending_balance, available_balance)
    VALUES (v_admin_user_id, 'USD', 0, 0, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT id INTO v_admin_wallet_id FROM public.wallets WHERE user_id = v_admin_user_id;
    UPDATE public.wallets
    SET balance = balance + v_admin_share,
        available_balance = available_balance + v_admin_share,
        updated_at = now()
    WHERE id = v_admin_wallet_id;
    INSERT INTO public.wallet_ledger (wallet_id, amount, type, description, reference_id, reference_type)
    VALUES (v_admin_wallet_id, v_admin_share, 'credit', '5% platform fee from ' || v_type, NEW.id::text, 'payment');
  END IF;

  IF v_type = 'booking' AND v_content_id IS NOT NULL THEN
    SELECT provider_id INTO v_provider_user_id
    FROM public.bookings WHERE id = v_content_id::uuid LIMIT 1;
  ELSIF v_type IN ('video', 'course') AND v_content_id IS NOT NULL THEN
    SELECT owner_id INTO v_provider_user_id
    FROM public.content_items WHERE id = v_content_id::uuid LIMIT 1;
    IF v_provider_user_id IS NULL THEN
      SELECT creator_id INTO v_provider_user_id
      FROM public.courses WHERE id = v_content_id::uuid LIMIT 1;
    END IF;
    IF v_provider_user_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = v_provider_user_id AND role = 'creator'
      ) INTO v_is_creator_sale;
    END IF;
  END IF;

  IF v_provider_user_id IS NOT NULL AND v_provider_share > 0 THEN
    INSERT INTO public.wallets (user_id, currency, balance, pending_balance, available_balance)
    VALUES (v_provider_user_id, 'USD', 0, 0, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_provider_user_id;

    IF v_is_creator_sale THEN
      UPDATE public.wallets
      SET balance = balance + v_provider_share,
          available_balance = available_balance + v_provider_share,
          updated_at = now()
      WHERE id = v_wallet.id;
      INSERT INTO public.wallet_ledger (wallet_id, amount, type, description, reference_id, reference_type, released)
      VALUES (v_wallet.id, v_provider_share, 'credit',
              'Creator earnings from ' || v_type || ' after platform commission', NEW.id::text, 'payment', true);
    ELSE
      UPDATE public.wallets
      SET pending_balance = pending_balance + v_provider_share, updated_at = now()
      WHERE id = v_wallet.id;
      INSERT INTO public.wallet_ledger (wallet_id, amount, type, description, reference_id, reference_type)
      VALUES (v_wallet.id, v_provider_share, 'credit',
              '95% earnings from ' || v_type || ' (held ' || v_hold_days || ' days)', NEW.id::text, 'payment');
      INSERT INTO public.wallet_pending_releases (wallet_id, source_type, source_id, amount, release_at)
      VALUES (v_wallet.id, v_type, v_content_id, v_provider_share,
              now() + (v_hold_days || ' days')::interval)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Move legacy creator holds into the available balance when this migration runs.
WITH creator_pending AS (
  SELECT w.id, w.pending_balance
  FROM public.wallets w
  WHERE w.pending_balance > 0
    AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = w.user_id AND ur.role = 'creator'
    )
  FOR UPDATE OF w
)
UPDATE public.wallets w
SET balance = w.balance + cp.pending_balance,
    available_balance = w.available_balance + cp.pending_balance,
    pending_balance = 0,
    updated_at = now()
FROM creator_pending cp
WHERE w.id = cp.id;

UPDATE public.wallet_ledger wl
SET released = true
FROM public.wallets w
WHERE wl.wallet_id = w.id
  AND wl.type = 'credit'
  AND wl.released = false
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = w.user_id AND ur.role = 'creator'
  );

UPDATE public.wallet_ledger wl
SET description = regexp_replace(
  COALESCE(wl.description, 'Creator earnings'),
  '\s*\(held [0-9]+ days\)|\s*\(pending 8-day release\)',
  ' (available immediately)',
  'gi'
)
FROM public.wallets w
WHERE wl.wallet_id = w.id
  AND wl.type = 'credit'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = w.user_id AND ur.role = 'creator'
  );
