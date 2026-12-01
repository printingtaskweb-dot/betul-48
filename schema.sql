-- WARNING: This schema is for structural context only and is not meant to be run standalone.
-- Production Row Level Security (RLS), RPCs, triggers, and incremental columns live across:
--   supabase_setup.sql, fix_user_profiles_rls.sql, and supabase/migrations/*.sql
--   (including supabase/migrations/20261202_complete_schema_sla_jobs_and_rls.sql).

CREATE TABLE public.departments (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  icon text NOT NULL DEFAULT '🏢'::text,
  color text NOT NULL DEFAULT '#6366f1'::text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  is_custom boolean DEFAULT false,
  created_by uuid,
  CONSTRAINT departments_pkey PRIMARY KEY (id),
  CONSTRAINT departments_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id)
);
CREATE TABLE public.complaints (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  ticket_number text UNIQUE,
  department_id uuid,
  citizen_name text,
  citizen_phone text,
  description text NOT NULL,
  latitude double precision,
  longitude double precision,
  address text,
  photo_url text,
  status USER-DEFINED DEFAULT 'pending'::complaint_status,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  location USER-DEFINED,
  assigned_to uuid,
  assigned_by uuid,
  assigned_at timestamp with time zone,
  assignment_notes text,
  ward_id uuid,
  area_id uuid,
  CONSTRAINT complaints_pkey PRIMARY KEY (id),
  CONSTRAINT complaints_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id),
  CONSTRAINT complaints_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id),
  CONSTRAINT complaints_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.user_profiles(id),
  CONSTRAINT complaints_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.user_profiles(id),
  CONSTRAINT complaints_ward_id_fkey FOREIGN KEY (ward_id) REFERENCES public.wards(id),
  CONSTRAINT complaints_area_id_fkey FOREIGN KEY (area_id) REFERENCES public.areas(id)
);
CREATE TABLE public.resolutions (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  complaint_id uuid,
  admin_note text,
  resolution_photo_url text,
  resolved_by text NOT NULL,
  resolved_at timestamp with time zone DEFAULT now(),
  CONSTRAINT resolutions_pkey PRIMARY KEY (id),
  CONSTRAINT resolutions_complaint_id_fkey FOREIGN KEY (complaint_id) REFERENCES public.complaints(id)
);
CREATE TABLE public.verifications (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  complaint_id uuid,
  verified_by USER-DEFINED NOT NULL,
  is_satisfied boolean NOT NULL,
  note text,
  verified_at timestamp with time zone DEFAULT now(),
  CONSTRAINT verifications_pkey PRIMARY KEY (id),
  CONSTRAINT verifications_complaint_id_fkey FOREIGN KEY (complaint_id) REFERENCES public.complaints(id)
);
CREATE TABLE public.user_profiles (
  id uuid NOT NULL,
  full_name text,
  phone text,
  language text DEFAULT 'en'::text CHECK (language = ANY (ARRAY['en'::text, 'hi'::text])),
  ward_number text,
  created_at timestamp with time zone DEFAULT now(),
  is_admin boolean DEFAULT false,
  linked_department_id uuid,
  role text DEFAULT 'citizen'::text CHECK (role = ANY (ARRAY['citizen'::text, 'pending_staff'::text, 'dept_staff'::text, 'admin'::text, 'rejected_staff'::text, 'municipal_administrator'::text, 'department_head'::text, 'supervisor'::text, 'field_employee'::text, 'management_viewer'::text, 'control_room'::text])),
  email text,
  city_id uuid,
  supervisor_id uuid,
  staff_code text UNIQUE,
  zone_id uuid,
  designation_id uuid,
  authority_role text,
  hierarchy_code text,
  district text,
  latitude numeric,
  longitude numeric,
  approval_status text DEFAULT 'approved'::text,
  approved_by uuid,
  approved_at timestamp with time zone,
  rejection_reason text,
  CONSTRAINT user_profiles_pkey PRIMARY KEY (id),
  CONSTRAINT user_profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id),
  CONSTRAINT user_profiles_linked_department_id_fkey FOREIGN KEY (linked_department_id) REFERENCES public.departments(id),
  CONSTRAINT user_profiles_city_id_fkey FOREIGN KEY (city_id) REFERENCES public.cities(id),
  CONSTRAINT user_profiles_supervisor_id_fkey FOREIGN KEY (supervisor_id) REFERENCES public.user_profiles(id),
  CONSTRAINT user_profiles_zone_id_fkey FOREIGN KEY (zone_id) REFERENCES public.zones(id),
  CONSTRAINT user_profiles_designation_id_fkey FOREIGN KEY (designation_id) REFERENCES public.designations(id)
);
CREATE TABLE public.role_approvals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  target_user_id uuid NOT NULL,
  approved_by uuid NOT NULL,
  previous_role text,
  new_role text NOT NULL,
  department_id uuid,
  action text NOT NULL CHECK (action = ANY (ARRAY['approved'::text, 'rejected'::text, 'revoked'::text])),
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT role_approvals_pkey PRIMARY KEY (id),
  CONSTRAINT role_approvals_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES public.user_profiles(id),
  CONSTRAINT role_approvals_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.user_profiles(id),
  CONSTRAINT role_approvals_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id)
);
CREATE TABLE public.cities (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  state text,
  slug text UNIQUE,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  latitude numeric,
  longitude numeric,
  district text,
  CONSTRAINT cities_pkey PRIMARY KEY (id)
);
CREATE TABLE public.zones (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  city_id uuid NOT NULL,
  name text NOT NULL,
  code text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT zones_pkey PRIMARY KEY (id),
  CONSTRAINT zones_city_id_fkey FOREIGN KEY (city_id) REFERENCES public.cities(id)
);
CREATE TABLE public.designations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL,
  tier integer NOT NULL CHECK (tier >= 1 AND tier <= 4),
  name text NOT NULL,
  name_hi text,
  maps_to_role text NOT NULL CHECK (maps_to_role = ANY (ARRAY['department_head'::text, 'supervisor'::text, 'field_employee'::text, 'control_room'::text, 'management_viewer'::text, 'dept_staff'::text])),
  scope_description text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  hierarchy_code text,
  CONSTRAINT designations_pkey PRIMARY KEY (id),
  CONSTRAINT designations_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id),
  CONSTRAINT designations_hierarchy_code_fkey FOREIGN KEY (hierarchy_code) REFERENCES public.hierarchy_roles(code)
);
CREATE TABLE public.hierarchy_roles (
  code text NOT NULL,
  name text NOT NULL,
  name_hi text,
  rank integer NOT NULL,
  parent_code text,
  scope_level text NOT NULL DEFAULT 'department'::text,
  maps_to_role text NOT NULL DEFAULT 'dept_staff'::text,
  can_approve boolean NOT NULL DEFAULT false,
  can_view_all boolean NOT NULL DEFAULT false,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT hierarchy_roles_pkey PRIMARY KEY (code),
  CONSTRAINT hierarchy_roles_parent_code_fkey FOREIGN KEY (parent_code) REFERENCES public.hierarchy_roles(code)
);
CREATE TABLE public.local_news (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  author_name text NOT NULL,
  author_phone text,
  area text NOT NULL,
  category text NOT NULL DEFAULT 'general'::text CHECK (category = ANY (ARRAY['news'::text, 'alert'::text, 'event'::text, 'thought'::text, 'general'::text])),
  title text,
  content text NOT NULL,
  photo_url text,
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])),
  approved_by uuid,
  approved_at timestamp with time zone,
  rejection_reason text,
  likes_count integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT local_news_pkey PRIMARY KEY (id),
  CONSTRAINT local_news_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES auth.users(id)
);
CREATE TABLE public.wards (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  city_id uuid,
  zone_id uuid,
  ward_number integer NOT NULL,
  name text NOT NULL,
  name_hindi text,
  description text,
  center_latitude double precision,
  center_longitude double precision,
  radius_meters integer NOT NULL DEFAULT 2000,
  pincode text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT wards_pkey PRIMARY KEY (id),
  CONSTRAINT wards_city_id_fkey FOREIGN KEY (city_id) REFERENCES public.cities(id),
  CONSTRAINT wards_zone_id_fkey FOREIGN KEY (zone_id) REFERENCES public.zones(id),
  CONSTRAINT wards_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.user_profiles(id)
);
CREATE TABLE public.areas (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  ward_id uuid NOT NULL,
  name text NOT NULL,
  name_hindi text,
  description text,
  center_latitude double precision,
  center_longitude double precision,
  radius_meters integer NOT NULL DEFAULT 500,
  pincode text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT areas_pkey PRIMARY KEY (id),
  CONSTRAINT areas_ward_id_fkey FOREIGN KEY (ward_id) REFERENCES public.wards(id),
  CONSTRAINT areas_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.user_profiles(id)
);
CREATE TABLE public.fcm_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  token text NOT NULL UNIQUE,
  platform text NOT NULL DEFAULT 'web'::text,
  user_agent text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fcm_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT fcm_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.notification_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  url text DEFAULT '/'::text,
  sent_to_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  sent_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT notification_log_pkey PRIMARY KEY (id),
  CONSTRAINT notification_log_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES auth.users(id)
);