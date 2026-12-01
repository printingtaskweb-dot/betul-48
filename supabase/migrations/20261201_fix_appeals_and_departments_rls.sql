-- =============================================================================
-- Citizen Appeals -> Verification Queue + Department Management RLS
-- =============================================================================

-- 1. Make appeal-to-verifier trigger idempotent so both trigger & RPC never duplicate rows
CREATE OR REPLACE FUNCTION public.queue_appeal_after_callback()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.request_type = 'appeal' AND NEW.complaint_id IS NOT NULL THEN
    INSERT INTO public.verification_requests (
      complaint_id,
      request_type,
      requested_by,
      reason,
      deadline_at
    )
    SELECT
      NEW.complaint_id,
      'appeal',
      NEW.created_by,
      NULLIF(trim(NEW.message), ''),
      now()
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.verification_requests vr
      WHERE vr.complaint_id = NEW.complaint_id
        AND vr.request_type = 'appeal'
        AND vr.status NOT IN ('completed', 'cancelled')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS queue_appeal_after_callback ON public.citizen_callback_requests;
CREATE TRIGGER queue_appeal_after_callback
  AFTER INSERT ON public.citizen_callback_requests
  FOR EACH ROW EXECUTE FUNCTION public.queue_appeal_after_callback();

-- Backfill any existing appeal callbacks missing an active/historical appeal verification request
INSERT INTO public.verification_requests (
  complaint_id,
  request_type,
  requested_by,
  reason,
  deadline_at,
  created_at
)
SELECT
  cb.complaint_id,
  'appeal',
  cb.created_by,
  NULLIF(trim(cb.message), ''),
  cb.created_at,
  cb.created_at
FROM public.citizen_callback_requests cb
WHERE cb.request_type = 'appeal'
  AND cb.complaint_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.verification_requests vr
    WHERE vr.complaint_id = cb.complaint_id
      AND vr.request_type = 'appeal'
  );

-- 2. RPC callable by CitizenCallbackPage (anon or authenticated) so appeals always reach verification_requests
CREATE OR REPLACE FUNCTION public.submit_citizen_appeal_to_verifier(
  p_complaint_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_created_id uuid;
BEGIN
  IF p_complaint_id IS NULL THEN
    RAISE EXCEPTION 'Complaint ID is required for an appeal';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.verification_requests
  WHERE complaint_id = p_complaint_id
    AND request_type = 'appeal'
    AND status NOT IN ('completed', 'cancelled')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN v_existing_id;
  END IF;

  INSERT INTO public.verification_requests (
    complaint_id,
    request_type,
    requested_by,
    reason,
    deadline_at
  )
  VALUES (
    p_complaint_id,
    'appeal',
    auth.uid(),
    NULLIF(trim(p_reason), ''),
    now()
  )
  RETURNING id INTO v_created_id;

  RETURN v_created_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_citizen_appeal_to_verifier(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_citizen_appeal_to_verifier(uuid, text) TO anon, authenticated;

-- 3. Allow Platform Admins & Municipal Commissioners to Create / Edit / Enable / Disable Departments
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active departments" ON public.departments;
CREATE POLICY "Public can read active departments"
  ON public.departments
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    OR EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.is_admin = true
          OR lower(coalesce(up.role, '')) IN (
            'admin',
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
          OR lower(coalesce(up.hierarchy_code, '')) IN (
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and Municipal Head can insert departments" ON public.departments;
CREATE POLICY "Admins and Municipal Head can insert departments"
  ON public.departments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.is_admin = true
          OR lower(coalesce(up.role, '')) IN (
            'admin',
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
          OR lower(coalesce(up.hierarchy_code, '')) IN (
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and Municipal Head can update departments" ON public.departments;
CREATE POLICY "Admins and Municipal Head can update departments"
  ON public.departments
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.is_admin = true
          OR lower(coalesce(up.role, '')) IN (
            'admin',
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
          OR lower(coalesce(up.hierarchy_code, '')) IN (
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.is_admin = true
          OR lower(coalesce(up.role, '')) IN (
            'admin',
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
          OR lower(coalesce(up.hierarchy_code, '')) IN (
            'platform_owner',
            'super_admin',
            'municipal_administrator',
            'municipal_commissioner',
            'commissioner'
          )
        )
    )
  );
