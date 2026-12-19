-- Add an approval timestamp so future bill rows can be ordered reliably across reward cycles.
-- Existing visit rows receive a timestamp at migration time; their original dates and amounts remain unchanged.
ALTER TABLE public.visits
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Allow an owner to approve a visit without entering a bill amount.
-- Blank amounts are stored as ₹0; configured minimum applies only to positive amounts.
CREATE OR REPLACE FUNCTION public.giftora_process_pending_visit(
  p_pending_id uuid, p_approve boolean, p_bill_amount numeric DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  pending_row public.pending_visits%ROWTYPE;
  customer_row_id uuid;
  minimum_bill numeric(10,2);
BEGIN
  SELECT pv.* INTO pending_row
  FROM public.pending_visits pv
  JOIN public.businesses b ON b.id=pv.business_id
  WHERE pv.id=p_pending_id AND b.owner_id=auth.uid() AND pv.status='pending'
  FOR UPDATE OF pv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending visit not found or not authorized'; END IF;

  IF p_approve THEN
    IF p_bill_amount IS NULL OR p_bill_amount < 0 THEN
      RAISE EXCEPTION 'Bill amount must be zero or greater';
    END IF;
    SELECT COALESCE(b.minimum_bill_amount,0) INTO minimum_bill
    FROM public.businesses b WHERE b.id=pending_row.business_id;
    IF p_bill_amount > 0 AND p_bill_amount < minimum_bill THEN
      RAISE EXCEPTION 'Minimum bill amount is ₹%', minimum_bill;
    END IF;

    SELECT c.id INTO customer_row_id FROM public.customers c
    WHERE c.business_id=pending_row.business_id
      AND regexp_replace(c.phone,'[^0-9]','','g')=regexp_replace(pending_row.customer_phone,'[^0-9]','','g')
    ORDER BY c.created_at ASC LIMIT 1;
    IF customer_row_id IS NULL THEN
      INSERT INTO public.customers(business_id,name,phone)
      VALUES(pending_row.business_id,pending_row.customer_name,pending_row.customer_phone)
      RETURNING id INTO customer_row_id;
    END IF;

    INSERT INTO public.customer_reward_journeys(business_id,customer_id,started_at,expires_at,visits_at_start,validity_days)
    SELECT pending_row.business_id,customer_row_id,now(),
      now()+make_interval(days=>COALESCE((SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id=pending_row.business_id AND r.active=true ORDER BY r.visits_required LIMIT 1),15)),
      (SELECT count(*) FROM public.visits v WHERE v.business_id=pending_row.business_id AND v.customer_id=customer_row_id),
      COALESCE((SELECT r.validity_days FROM public.rewards r
        WHERE r.business_id=pending_row.business_id AND r.active=true ORDER BY r.visits_required LIMIT 1),15)
    ON CONFLICT(business_id,customer_id) DO NOTHING;

    INSERT INTO public.visits(business_id,customer_id,visit_date,bill_amount)
    VALUES(pending_row.business_id,customer_row_id,CURRENT_DATE,p_bill_amount);
    UPDATE public.pending_visits SET status='approved',processed_at=now(),bill_amount=p_bill_amount WHERE id=p_pending_id;
  ELSE
    UPDATE public.pending_visits SET status='rejected',processed_at=now() WHERE id=p_pending_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.giftora_process_pending_visit(uuid,boolean,numeric) TO authenticated;
