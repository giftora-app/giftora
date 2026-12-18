-- GIFTORA 061: atomic Master Admin payment verification and subscription activation.
BEGIN;

CREATE OR REPLACE FUNCTION public.giftora_master_admin_review_payment_request(
  p_request_id uuid,
  p_status text,
  p_admin_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  request_row public.subscription_payment_requests%ROWTYPE;
  config_row public.business_subscriptions%ROWTYPE;
  cycle_days integer;
  period_start timestamptz;
  period_end timestamptz;
  now_at timestamptz := now();
BEGIN
  IF NOT public.is_giftora_master_admin() THEN
    RAISE EXCEPTION 'Master Admin access required';
  END IF;
  IF p_status NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Invalid payment review status';
  END IF;

  SELECT * INTO request_row
  FROM public.subscription_payment_requests
  WHERE id = p_request_id AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending payment request not found';
  END IF;

  IF p_status = 'rejected' THEN
    UPDATE public.subscription_payment_requests
    SET status = 'rejected', admin_note = NULLIF(left(COALESCE(p_admin_note,''),1000),''),
        reviewed_at = now_at, reviewed_by = auth.uid()
    WHERE id = p_request_id;
    RETURN;
  END IF;

  SELECT * INTO config_row
  FROM public.business_subscriptions
  WHERE business_id = request_row.business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.business_subscriptions(business_id, status, trial_days, price_inr, billing_cycle)
    VALUES (request_row.business_id, 'not_started', 3, request_row.amount_inr, 'monthly')
    RETURNING * INTO config_row;
  END IF;

  IF config_row.billing_cycle = 'free' OR config_row.price_inr <> request_row.amount_inr THEN
    RAISE EXCEPTION 'Payment request no longer matches the configured subscription price';
  END IF;

  period_start := GREATEST(now_at, COALESCE(config_row.current_period_end, now_at));
  cycle_days := CASE config_row.billing_cycle
    WHEN 'monthly' THEN 30
    WHEN 'six_months' THEN 182
    WHEN 'yearly' THEN 365
    WHEN 'one_time' THEN NULL
    WHEN 'free' THEN NULL
    WHEN 'custom' THEN COALESCE(config_row.period_days,30)
    ELSE 30
  END;
  period_end := CASE WHEN cycle_days IS NULL THEN NULL ELSE period_start + make_interval(days => cycle_days) END;

  UPDATE public.business_subscriptions
  SET status = CASE WHEN config_row.billing_cycle = 'free' THEN 'free' ELSE 'active' END,
      price_inr = request_row.amount_inr,
      current_period_start = period_start,
      current_period_end = period_end,
      updated_at = now_at
  WHERE business_id = request_row.business_id;

  UPDATE public.subscription_payment_requests
  SET status = 'approved', admin_note = NULLIF(left(COALESCE(p_admin_note,''),1000),''),
      reviewed_at = now_at, reviewed_by = auth.uid()
  WHERE id = p_request_id;

  INSERT INTO public.business_payments(
    business_id, amount_inr, payment_status, provider, provider_payment_id,
    period_start, period_end, paid_at
  )
  VALUES (
    request_row.business_id, request_row.amount_inr, 'successful', 'manual_upi',
    NULLIF(request_row.transaction_id,''),
    period_start::date, period_end::date, now_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_master_admin_review_payment_request(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.giftora_master_admin_review_payment_request(uuid,text,text) TO authenticated;

COMMIT;
