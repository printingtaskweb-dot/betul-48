-- =============================================================================
-- Betul Nagar: Complete Schema Parity, SLA/Reopen Columns, Job Queue,
-- Server-Side Paused SLA Recomputation, Automated Escalation & RLS Hardening
-- Safe & Idempotent: may be re-run without dropping live data.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Optional Complaint Photo Array, SLA Tracking, Rework & Reopen Columns
-- -----------------------------------------------------------------------------
ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS photo_urls text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS deadline_at timestamptz DEFAULT (now() + interval '48 hours'),
  ADD COLUMN IF NOT EXISTS sla_paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sla_paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS total_pause_duration_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sla_breached boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sla_breached_at timestamptz,
  ADD COLUMN IF NOT EXISTS escalation_level integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_escalated_at timestamptz,
  ADD COLUMN IF NOT EXISTS rework_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reopen_eligible_until timestamptz;

-- Backfill missing deadlines (48h SLA default + recorded pause minutes)
UPDATE public.complaints
SET deadline_at = COALESCE(created_at, now())
  + interval '48 hours'
  + make_interval(mins => GREATEST(0, COALESCE(total_pause_duration_minutes, 0)))
WHERE deadline_at IS NULL;

-- Ensure new complaints receive an automatic 48h SLA deadline when omitted
CREATE OR REPLACE FUNCTION public.set_default_complaint_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.deadline_at IS NULL THEN
    NEW.deadline_at := COALESCE(NEW.created_at, now()) + interval '48 hours';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_default_complaint_deadline ON public.complaints;
CREATE TRIGGER trg_set_default_complaint_deadline
  BEFORE INSERT ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.set_default_complaint_deadline();

-- Server-side trigger keeping paused SLA timestamps and deadline extensions exact
CREATE OR REPLACE FUNCTION public.sync_paused_sla_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pause_mins integer := 0;
BEGIN
  -- Auto-settle SLA pause clock when complaint reaches a terminal/resolved state
  IF NEW.status IN ('resolved', 'verified', 'rejected')
     AND COALESCE(NEW.sla_paused, false) = true THEN
    IF NEW.sla_paused_at IS NOT NULL THEN
      v_pause_mins := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - NEW.sla_paused_at)) / 60.0)::integer);
      NEW.total_pause_duration_minutes := GREATEST(0, COALESCE(NEW.total_pause_duration_minutes, 0)) + v_pause_mins;
      IF NEW.deadline_at IS NOT NULL AND v_pause_mins > 0 THEN
        NEW.deadline_at := NEW.deadline_at + make_interval(mins => v_pause_mins);
      END IF;
    END IF;
    NEW.sla_paused := false;
    NEW.sla_paused_at := NULL;
    RETURN NEW;
  END IF;

  -- Starting pause: stamp pause time and clear active breach flag
  IF COALESCE(NEW.sla_paused, false) = true
     AND COALESCE(OLD.sla_paused, false) = false THEN
    NEW.sla_paused_at := COALESCE(NEW.sla_paused_at, now());
    NEW.sla_breached := false;
  END IF;

  -- Resuming SLA: extend deadline server-side unless client already added pause minutes
  IF COALESCE(NEW.sla_paused, false) = false
     AND COALESCE(OLD.sla_paused, false) = true THEN
    IF OLD.sla_paused_at IS NOT NULL
       AND COALESCE(NEW.total_pause_duration_minutes, 0) <= COALESCE(OLD.total_pause_duration_minutes, 0) THEN
      v_pause_mins := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - OLD.sla_paused_at)) / 60.0)::integer);
      NEW.total_pause_duration_minutes := GREATEST(0, COALESCE(OLD.total_pause_duration_minutes, 0)) + v_pause_mins;
      NEW.deadline_at := COALESCE(NEW.deadline_at, OLD.deadline_at, COALESCE(OLD.created_at, now()) + interval '48 hours')
        + make_interval(mins => v_pause_mins);
    END IF;
    NEW.sla_paused_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_paused_sla_schedule ON public.complaints;
CREATE TRIGGER trg_sync_paused_sla_schedule
  BEFORE UPDATE ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.sync_paused_sla_schedule();

CREATE INDEX IF NOT EXISTS idx_complaints_sla_open
  ON public.complaints (status, sla_paused, deadline_at)
  WHERE status IN ('pending', 'in_progress');

-- -----------------------------------------------------------------------------
-- 2. User Profile CSV Export Permission & City Tenant Metadata
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS can_export_data boolean NOT NULL DEFAULT false;

ALTER TABLE public.cities
  ADD COLUMN IF NOT EXISTS tenant_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS logo_url text;

-- -----------------------------------------------------------------------------
-- 3. Recreate dept_complaints View with Ward, Multi-Photo, SLA & Reopen Fields
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.dept_complaints CASCADE;

CREATE VIEW public.dept_complaints AS
SELECT
  c.id,
  c.ticket_number,
  c.department_id,
  d.name AS dept_name,
  d.slug AS dept_slug,
  d.color AS dept_color,
  d.icon AS dept_icon,
  c.citizen_name,
  c.citizen_phone,
  c.description,
  c.latitude,
  c.longitude,
  c.address,
  c.photo_url,
  c.status,
  c.created_at,
  c.updated_at,
  c.assigned_to,
  c.assigned_by,
  c.assigned_at,
  c.assignment_notes,
  assignee.full_name AS assigned_name,
  assignee.phone AS assigned_phone,
  assignee.role AS assigned_role,
  assignee.staff_code AS assigned_code,
  r.admin_note AS resolution_note,
  r.resolution_photo_url AS resolution_photo,
  r.resolved_by,
  r.resolved_at,
  v.is_satisfied AS citizen_satisfied,
  v.verified_at AS citizen_verified_at,
  c.ward_id,
  c.area_id,
  c.photo_urls,
  c.deadline_at,
  c.sla_paused,
  c.sla_paused_at,
  c.total_pause_duration_minutes,
  c.sla_breached,
  c.sla_breached_at,
  c.escalation_level,
  c.last_escalated_at,
  c.rework_count,
  c.closed_at,
  c.reopen_eligible_until
FROM public.complaints c
LEFT JOIN public.departments d ON c.department_id = d.id
LEFT JOIN public.user_profiles assignee ON c.assigned_to = assignee.id
LEFT JOIN LATERAL (
  SELECT res.admin_note, res.resolution_photo_url, res.resolved_by, res.resolved_at
  FROM public.resolutions res
  WHERE res.complaint_id = c.id
  ORDER BY res.resolved_at DESC NULLS LAST
  LIMIT 1
) r ON true
LEFT JOIN LATERAL (
  SELECT ver.is_satisfied, ver.verified_at
  FROM public.verifications ver
  WHERE ver.complaint_id = c.id
  ORDER BY ver.verified_at DESC NULLS LAST
  LIMIT 1
) v ON true;

-- -----------------------------------------------------------------------------
-- 4. Platform Support Access, System Jobs & Staff Tracking Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_support_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'revoked', 'expired')),
  duration_hours integer NOT NULL DEFAULT 12 CHECK (duration_hours >= 1 AND duration_hours <= 168),
  expires_at timestamptz,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.system_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  retry_count integer NOT NULL DEFAULT 0,
  error_message text,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_jobs
  ADD COLUMN IF NOT EXISTS result jsonb;

CREATE INDEX IF NOT EXISTS idx_system_jobs_status_created
  ON public.system_jobs (status, created_at ASC);

CREATE TABLE IF NOT EXISTS public.staff_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ward_id text,
  ward_name text,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  accuracy double precision,
  distance_from_center double precision,
  is_outside_area boolean NOT NULL DEFAULT false,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_locations_staff_recorded
  ON public.staff_locations (staff_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.staff_geofence_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ward_id text,
  ward_name text,
  department_name text,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  distance_meters double precision,
  alert_type text NOT NULL DEFAULT 'boundary_breach',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_geofence_alerts_created
  ON public.staff_geofence_alerts (created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Non-Recursive Security Helper Functions & Complete Table RLS Hardening
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_betul_platform_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND (
        up.is_admin = true
        OR lower(coalesce(up.role, '')) IN ('platform_owner', 'super_admin', 'admin')
        OR lower(coalesce(up.hierarchy_code, '')) IN ('platform_owner', 'super_admin')
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_betul_platform_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_betul_platform_owner() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_betul_admin_or_exec()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND (
        up.is_admin = true
        OR lower(coalesce(up.role, '')) IN (
          'admin', 'platform_owner', 'super_admin',
          'municipal_administrator', 'municipal_commissioner',
          'commissioner', 'deputy_commissioner'
        )
        OR lower(coalesce(up.hierarchy_code, '')) IN (
          'platform_owner', 'super_admin',
          'municipal_administrator', 'municipal_commissioner',
          'commissioner', 'deputy_commissioner'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_betul_admin_or_exec() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_betul_admin_or_exec() TO authenticated;

-- Enable RLS uniformly across every domain table (ensuring zero unguarded tables)
ALTER TABLE IF EXISTS public.cities ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.hierarchy_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.role_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.resolutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.local_news ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.wards ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.fcm_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notification_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.platform_support_access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.staff_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.staff_geofence_alerts ENABLE ROW LEVEL SECURITY;

-- Policies for cities
DROP POLICY IF EXISTS "cities_select_active_or_owner" ON public.cities;
CREATE POLICY "cities_select_active_or_owner"
  ON public.cities FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_betul_platform_owner());

DROP POLICY IF EXISTS "cities_write_platform_owner" ON public.cities;
CREATE POLICY "cities_write_platform_owner"
  ON public.cities FOR ALL
  TO authenticated
  USING (public.is_betul_platform_owner())
  WITH CHECK (public.is_betul_platform_owner());

-- Policies for zones, designations, hierarchy_roles, areas
DROP POLICY IF EXISTS "zones_read_all" ON public.zones;
CREATE POLICY "zones_read_all"
  ON public.zones FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "zones_write_exec" ON public.zones;
CREATE POLICY "zones_write_exec"
  ON public.zones FOR ALL TO authenticated
  USING (public.is_betul_admin_or_exec())
  WITH CHECK (public.is_betul_admin_or_exec());

DROP POLICY IF EXISTS "designations_read_all" ON public.designations;
CREATE POLICY "designations_read_all"
  ON public.designations FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "designations_write_admin" ON public.designations;
CREATE POLICY "designations_write_admin"
  ON public.designations FOR ALL TO authenticated
  USING (public.is_betul_platform_owner())
  WITH CHECK (public.is_betul_platform_owner());

DROP POLICY IF EXISTS "hierarchy_roles_read_all" ON public.hierarchy_roles;
CREATE POLICY "hierarchy_roles_read_all"
  ON public.hierarchy_roles FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "areas_read_all" ON public.areas;
CREATE POLICY "areas_read_all"
  ON public.areas FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "areas_write_exec" ON public.areas;
CREATE POLICY "areas_write_exec"
  ON public.areas FOR ALL TO authenticated
  USING (public.is_betul_admin_or_exec())
  WITH CHECK (public.is_betul_admin_or_exec());

-- Policies for role_approvals (auditable staff actions)
DROP POLICY IF EXISTS "role_approvals_select_staff_or_admin" ON public.role_approvals;
CREATE POLICY "role_approvals_select_staff_or_admin"
  ON public.role_approvals FOR SELECT TO authenticated
  USING (target_user_id = auth.uid() OR approved_by = auth.uid() OR public.is_betul_admin_or_exec());

DROP POLICY IF EXISTS "role_approvals_insert_admin" ON public.role_approvals;
CREATE POLICY "role_approvals_insert_admin"
  ON public.role_approvals FOR INSERT TO authenticated
  WITH CHECK (public.is_betul_admin_or_exec());

-- Policies for platform_support_access_requests & system_jobs
DROP POLICY IF EXISTS "support_requests_owner_only" ON public.platform_support_access_requests;
CREATE POLICY "support_requests_owner_only"
  ON public.platform_support_access_requests FOR ALL TO authenticated
  USING (public.is_betul_platform_owner())
  WITH CHECK (public.is_betul_platform_owner());

DROP POLICY IF EXISTS "system_jobs_owner_only" ON public.system_jobs;
CREATE POLICY "system_jobs_owner_only"
  ON public.system_jobs FOR ALL TO authenticated
  USING (public.is_betul_platform_owner())
  WITH CHECK (public.is_betul_platform_owner());

-- Policies for staff_locations & staff_geofence_alerts
DROP POLICY IF EXISTS "staff_locations_insert_self" ON public.staff_locations;
CREATE POLICY "staff_locations_insert_self"
  ON public.staff_locations FOR INSERT TO authenticated
  WITH CHECK (staff_id = auth.uid());

DROP POLICY IF EXISTS "staff_locations_read_self_or_supervisors" ON public.staff_locations;
CREATE POLICY "staff_locations_read_self_or_supervisors"
  ON public.staff_locations FOR SELECT TO authenticated
  USING (
    staff_id = auth.uid()
    OR public.is_betul_admin_or_exec()
    OR public.current_profile_has_role(ARRAY['department_head', 'area_officer', 'supervisor', 'control_room'])
  );

DROP POLICY IF EXISTS "staff_geofence_alerts_insert_self" ON public.staff_geofence_alerts;
CREATE POLICY "staff_geofence_alerts_insert_self"
  ON public.staff_geofence_alerts FOR INSERT TO authenticated
  WITH CHECK (staff_id = auth.uid());

DROP POLICY IF EXISTS "staff_geofence_alerts_read_manage" ON public.staff_geofence_alerts;
CREATE POLICY "staff_geofence_alerts_read_manage"
  ON public.staff_geofence_alerts FOR ALL TO authenticated
  USING (
    staff_id = auth.uid()
    OR public.is_betul_admin_or_exec()
    OR public.current_profile_has_role(ARRAY['department_head', 'area_officer', 'supervisor', 'control_room'])
  )
  WITH CHECK (
    staff_id = auth.uid()
    OR public.is_betul_admin_or_exec()
  );

-- -----------------------------------------------------------------------------
-- 6. Server-Side Paused SLA Recomputation, Escalation & Job Worker RPCs + pg_cron
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recompute_paused_sla_schedules()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_backfilled integer := 0;
  v_recomputed integer := 0;
  v_settled integer := 0;
  v_long_paused_queued integer := 0;
  v_rec record;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_betul_admin_or_exec() THEN
    RAISE EXCEPTION 'Unauthorized: only municipal executives or service worker may recompute SLA schedules';
  END IF;

  -- 1) Backfill null deadlines while honoring prior paused minutes
  UPDATE public.complaints
  SET
    deadline_at = COALESCE(created_at, now())
      + interval '48 hours'
      + make_interval(mins => GREATEST(0, COALESCE(total_pause_duration_minutes, 0))),
    updated_at = now()
  WHERE status IN ('pending', 'in_progress')
    AND deadline_at IS NULL;
  GET DIAGNOSTICS v_backfilled = ROW_COUNT;

  -- 2) Settle any paused flags left open on resolved/verified/rejected complaints
  UPDATE public.complaints
  SET
    sla_paused = false,
    updated_at = now()
  WHERE status IN ('resolved', 'verified', 'rejected')
    AND COALESCE(sla_paused, false) = true;
  GET DIAGNOSTICS v_settled = ROW_COUNT;

  -- 3) Reconcile active tickets whose deadlines undercount stored total_pause_duration_minutes
  UPDATE public.complaints
  SET
    deadline_at = COALESCE(created_at, now())
      + interval '48 hours'
      + make_interval(mins => COALESCE(total_pause_duration_minutes, 0)),
    updated_at = now()
  WHERE status IN ('pending', 'in_progress')
    AND COALESCE(total_pause_duration_minutes, 0) > 0
    AND deadline_at < (
      COALESCE(created_at, now())
      + interval '48 hours'
      + make_interval(mins => COALESCE(total_pause_duration_minutes, 0))
    );
  GET DIAGNOSTICS v_recomputed = ROW_COUNT;

  -- 4) Clear breach flags on actively paused complaints & audit pauses > 72 hours
  UPDATE public.complaints
  SET sla_breached = false
  WHERE status IN ('pending', 'in_progress')
    AND COALESCE(sla_paused, false) = true
    AND sla_breached = true;

  FOR v_rec IN
    SELECT c.id, c.ticket_number, c.sla_paused_at
    FROM public.complaints c
    WHERE c.status IN ('pending', 'in_progress')
      AND COALESCE(c.sla_paused, false) = true
      AND c.sla_paused_at IS NOT NULL
      AND c.sla_paused_at < (now() - interval '72 hours')
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.system_jobs j
      WHERE j.job_type = 'sla_pause_audit'
        AND j.payload ->> 'complaint_id' = v_rec.id::text
        AND j.created_at > (now() - interval '24 hours')
    ) THEN
      INSERT INTO public.system_jobs (job_type, payload, status)
      VALUES (
        'sla_pause_audit',
        jsonb_build_object(
          'complaint_id', v_rec.id,
          'ticket_number', v_rec.ticket_number,
          'paused_since', v_rec.sla_paused_at
        ),
        'pending'
      );
      v_long_paused_queued := v_long_paused_queued + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'backfilled', v_backfilled,
    'recomputed', v_recomputed,
    'settled', v_settled,
    'long_paused_queued', v_long_paused_queued,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_paused_sla_schedules() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recompute_paused_sla_schedules() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.escalate_overdue_complaints()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recompute jsonb;
  v_rec record;
  v_checked integer := 0;
  v_escalated integer := 0;
  v_escalated_tier2 integer := 0;
  v_cleared integer := 0;
  v_next_level integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_betul_admin_or_exec() THEN
    RAISE EXCEPTION 'Unauthorized: only municipal executives or service worker may run SLA escalation';
  END IF;

  -- Reconcile all paused & uninitialized SLA schedules before checking overdue tickets
  v_recompute := public.recompute_paused_sla_schedules();

  -- Clear stale breach flags where deadline moved into the future
  UPDATE public.complaints
  SET sla_breached = false
  WHERE status IN ('pending', 'in_progress')
    AND sla_breached = true
    AND (COALESCE(sla_paused, false) = true OR deadline_at >= now());
  GET DIAGNOSTICS v_cleared = ROW_COUNT;

  FOR v_rec IN
    SELECT
      c.id,
      c.ticket_number,
      c.department_id,
      c.assigned_to,
      c.deadline_at,
      COALESCE(c.escalation_level, 0) AS current_level,
      c.last_escalated_at
    FROM public.complaints c
    WHERE c.status IN ('pending', 'in_progress')
      AND COALESCE(c.sla_paused, false) = false
      AND c.deadline_at IS NOT NULL
      AND c.deadline_at < now()
    ORDER BY c.deadline_at ASC
    LIMIT 100
  LOOP
    v_checked := v_checked + 1;

    -- Tier 1 breach OR Tier 2 executive escalation (> 24h after Tier 1)
    IF v_rec.current_level = 0
       OR (v_rec.current_level = 1 AND v_rec.last_escalated_at IS NOT NULL AND v_rec.last_escalated_at < (now() - interval '24 hours')) THEN
      v_next_level := LEAST(2, v_rec.current_level + 1);

      UPDATE public.complaints
      SET
        sla_breached = true,
        sla_breached_at = COALESCE(sla_breached_at, now()),
        escalation_level = v_next_level,
        last_escalated_at = now(),
        updated_at = now()
      WHERE id = v_rec.id;

      IF NOT EXISTS (
        SELECT 1
        FROM public.system_jobs j
        WHERE j.job_type = 'sla_breach_escalation'
          AND j.payload ->> 'complaint_id' = v_rec.id::text
          AND COALESCE((j.payload ->> 'escalation_level')::integer, 1) = v_next_level
          AND j.created_at > (now() - interval '24 hours')
      ) THEN
        INSERT INTO public.system_jobs (job_type, payload, status)
        VALUES (
          'sla_breach_escalation',
          jsonb_build_object(
            'complaint_id', v_rec.id,
            'ticket_number', v_rec.ticket_number,
            'department_id', v_rec.department_id,
            'deadline_at', v_rec.deadline_at,
            'escalation_level', v_next_level
          ),
          'pending'
        );
      END IF;

      INSERT INTO public.verification_requests (complaint_id, request_type, reason, deadline_at)
      SELECT
        v_rec.id,
        'no_response',
        format('Automated SLA Breach Escalation (Level %s > deadline)', v_next_level),
        now() + interval '24 hours'
      WHERE NOT EXISTS (
        SELECT 1 FROM public.verification_requests vr
        WHERE vr.complaint_id = v_rec.id
          AND vr.status NOT IN ('completed', 'cancelled')
      );

      v_escalated := v_escalated + 1;
      IF v_next_level >= 2 THEN
        v_escalated_tier2 := v_escalated_tier2 + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'recompute', v_recompute,
    'checked', v_checked,
    'escalated', v_escalated,
    'escalated_tier2', v_escalated_tier2,
    'cleared', v_cleared,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.escalate_overdue_complaints() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.escalate_overdue_complaints() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.process_pending_system_jobs(p_limit integer DEFAULT 25)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job record;
  v_processed integer := 0;
  v_completed integer := 0;
  v_failed integer := 0;
  v_expired_support integer := 0;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
  v_job_result jsonb;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_betul_platform_owner() THEN
    RAISE EXCEPTION 'Unauthorized: only platform owner/admin or service worker may process jobs';
  END IF;

  -- Expire timed support access requests automatically during each sweep
  UPDATE public.platform_support_access_requests
  SET status = 'expired'
  WHERE status = 'approved'
    AND expires_at IS NOT NULL
    AND expires_at < now();
  GET DIAGNOSTICS v_expired_support = ROW_COUNT;

  FOR v_job IN
    SELECT *
    FROM public.system_jobs
    WHERE status = 'pending'
    ORDER BY created_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    v_processed := v_processed + 1;
    v_job_result := '{}'::jsonb;
    BEGIN
      UPDATE public.system_jobs
      SET status = 'processing', last_run_at = now(), updated_at = now()
      WHERE id = v_job.id;

      IF v_job.job_type = 'sla_breach_escalation' THEN
        INSERT INTO public.notification_log (title, body, url, sent_to_count, failed_count, created_at)
        VALUES (
          format('SLA Level %s Breach Escalation', COALESCE(v_job.payload ->> 'escalation_level', '1')),
          format(
            'Ticket %s exceeded SLA deadline and was queued for executive review.',
            COALESCE(v_job.payload ->> 'ticket_number', v_job.id::text)
          ),
          format('/track?ticket=%s', COALESCE(v_job.payload ->> 'ticket_number', '')),
          1,
          0,
          now()
        );
        v_job_result := jsonb_build_object(
          'action', 'logged_sla_escalation',
          'ticket_number', v_job.payload ->> 'ticket_number',
          'escalation_level', COALESCE(v_job.payload ->> 'escalation_level', '1')
        );

      ELSIF v_job.job_type = 'sla_pause_audit' THEN
        INSERT INTO public.notification_log (title, body, url, sent_to_count, failed_count, created_at)
        VALUES (
          'Extended SLA Pause Alert',
          format(
            'Ticket %s has remained SLA-paused for over 72 hours.',
            COALESCE(v_job.payload ->> 'ticket_number', v_job.id::text)
          ),
          format('/track?ticket=%s', COALESCE(v_job.payload ->> 'ticket_number', '')),
          1,
          0,
          now()
        );
        v_job_result := jsonb_build_object('action', 'logged_pause_audit');

      ELSIF v_job.job_type IN ('sla_schedule_recompute', 'recompute_sla_schedules') THEN
        v_job_result := public.recompute_paused_sla_schedules();

      ELSIF v_job.job_type IN ('support_access_cleanup', 'cleanup_expired_support') THEN
        v_job_result := jsonb_build_object('expired_support_requests', v_expired_support);

      ELSIF v_job.job_type IN ('push_notification', 'broadcast_alert') THEN
        INSERT INTO public.notification_log (title, body, url, sent_to_count, failed_count, created_at)
        VALUES (
          COALESCE(v_job.payload ->> 'title', 'Betul Nagar Alert'),
          COALESCE(v_job.payload ->> 'body', 'System notification processed'),
          COALESCE(v_job.payload ->> 'url', '/'),
          1,
          0,
          now()
        );
        v_job_result := jsonb_build_object('action', 'notification_logged');

      ELSE
        RAISE EXCEPTION 'Unsupported job_type: %', v_job.job_type;
      END IF;

      UPDATE public.system_jobs
      SET
        status = 'completed',
        error_message = NULL,
        result = v_job_result,
        updated_at = now()
      WHERE id = v_job.id;

      v_completed := v_completed + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.system_jobs
      SET
        status = 'failed',
        retry_count = COALESCE(v_job.retry_count, 0) + 1,
        error_message = SQLERRM,
        updated_at = now()
      WHERE id = v_job.id;

      v_failed := v_failed + 1;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'processed', v_processed,
    'completed', v_completed,
    'failed', v_failed,
    'expired_support', v_expired_support,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_pending_system_jobs(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_pending_system_jobs(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.retry_system_job(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_betul_platform_owner() THEN
    RAISE EXCEPTION 'Unauthorized: only platform owner may retry system jobs';
  END IF;

  UPDATE public.system_jobs
  SET
    status = 'pending',
    error_message = NULL,
    updated_at = now()
  WHERE id = p_job_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'System job % not found', p_job_id;
  END IF;

  RETURN public.process_pending_system_jobs(10);
END;
$$;

REVOKE ALL ON FUNCTION public.retry_system_job(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.retry_system_job(uuid) TO authenticated, service_role;

-- Schedule automated runs when pg_cron extension is active in Supabase
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('betul-sla-recompute')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'betul-sla-recompute');

    PERFORM cron.unschedule('betul-sla-escalation')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'betul-sla-escalation');

    PERFORM cron.unschedule('betul-system-jobs-worker')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'betul-system-jobs-worker');

    PERFORM cron.schedule(
      'betul-sla-recompute',
      '*/10 * * * *',
      'SELECT public.recompute_paused_sla_schedules();'
    );

    PERFORM cron.schedule(
      'betul-sla-escalation',
      '*/15 * * * *',
      'SELECT public.escalate_overdue_complaints();'
    );

    PERFORM cron.schedule(
      'betul-system-jobs-worker',
      '*/5 * * * *',
      'SELECT public.process_pending_system_jobs(25);'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Skipping pg_cron schedule setup (%): configure Supabase Cron or GitHub sla-cron.yml.', SQLERRM;
END;
$$;
