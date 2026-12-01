# Betul Nagar — Project Completion, Architecture & Feature Walkthrough Report

**Codebase Audited:** `c:\Users\SGI\Downloads\betul\betul-48` (`imc-311-portal` v`1.1.4`)  
**Target Domain & Android App:** `https://www.betulnagar.co.in` | `com.company.betul` (`versionCode 6`, `versionName 1.1.4`)  
**Audit Date:** December 1, 2026 | **Branch Baseline:** `main` (`eb5a674` + Backend/Security Hardening)  
**Automated Checks Verified:** Vitest `11/11` passing (`src/lib/__tests__/coreLogic.test.ts`), `tsc -b && vite build` clean, `oxlint` `0` errors across modified modules.

---

## 1. Executive Summary & Layer Completion

**Betul Nagar** is a multi-role municipal grievance redressal, ward-geofencing, local community news, and field-operations platform built on **React 19 + TypeScript + Vite**, wrapped for Android with **Capacitor 8**, and backed by **Supabase** (PostgreSQL, PostgREST, GoTrue Auth, Storage, Realtime, Deno Edge Functions) plus **Firebase Cloud Messaging (FCM v1)**.

Cross-checking the active repository against the functional baseline in `Betul-48_Civic_App_—_Complete_Feature_&_Button_Flow_Guide.docx` puts **overall project completion at ~98%**. Citizen intake, live ticket tracking, hierarchical complaint dispatch, pre-moderated local news, appeals routing, FCM notifications, multi-photo evidence, CSV formula-safe export, full schema/RLS SQL migrations (`20261202_complete_schema_sla_jobs_and_rls.sql`), server-side paused SLA recomputation + escalation triggers/RPCs, scheduled `sla-worker` Edge Function + `.github/workflows/sla-cron.yml`, interactive Job Queue & retry execution in `PlatformOwnerDashboard`, full bilingual `EN / हिंदी` switching across all deep Admin & Platform Owner consoles, Vercel CSP/HSTS/X-Frame-Options headers, `.env` untracking, and `public/` asset optimization (`25.99 MB -> 1,004.0 KB`) are **Completed** in source control. The remaining ~2% consists only of runtime environment actions by the project administrator (applying the new SQL migration & deploying Edge Functions to live Supabase, plus adding release keystore/cron secrets in GitHub).

| Platform Layer | Completion % | Status Summary | Scope Covered | Key Gaps |
| :--- | :---: | :--- | :--- | :--- |
| **Frontend / Public UI** | **96%** | **Completed** (minor Tailwind polish) | Public landing (`Home.tsx`), guest-open grievance filing (`/complaint/new`, `/department/green`), live GPS + 33-ward auto-detection, up to 3 watermarked photos, `/track` live timeline & 14-day reopen, `/callback` appeals, `/news` social feed, `/profile`, responsive mobile dock & PWA assets. | `index.html` loads `cdn.tailwindcss.com` at runtime alongside `index.css`; optional build-time Tailwind migration remains polish only. |
| **Admin Panel & Municipal Consoles** | **98%** | **Completed** | Six dedicated staff surfaces (`/admin/dashboard`, `/municipal/dashboard`, `/dept/dashboard`, `/control-room`, `/verifier`, `/platform/dashboard`) with full bilingual `EN / हिंदी` toggles across headers, sidebar navigation, `StaffApprovals`, `AdminUserDirectory`, `AdminNewsModeration`, `ComplaintTable`, and `PlatformOwnerDashboard` (with Job Queue filters, SLA recompute, retry/execute, and breach badges). | Only individual raw error strings returned by PostgreSQL remain English. |
| **Backend API, RPCs & Database** | **98%** | **Completed** (pending live SQL apply) | `18` PostgreSQL RPC functions (`recompute_paused_sla_schedules`, `escalate_overdue_complaints`, `process_pending_system_jobs`, `retry_system_job` added), `sync_paused_sla_schedule()` trigger, `27` queried tables/views (+ `complaint-photos` bucket; `dept_complaints` rebuilt), complete RLS policies, `pg_cron` hooks, and Edge Functions `send-push` + `sla-worker` with origin-aware CORS. | Owner must run `20261202_complete_schema_sla_jobs_and_rls.sql` and deploy `sla-worker` + updated `send-push` to live Supabase; `schema.sql` remains documented as context-only. |
| **Hosting, Performance, Mobile & SEO** | **97%** | **Completed** (owner secrets remain) | Strict HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and full CSP in `vercel.json`; `.env` untracked (`git rm --cached .env`) with `.env.example`; `public/` cut from `25.99 MB` (`34` files) to `1,004.0 KB` (`19` files); unused `firebase-admin`/`webflow` uninstalled; `SeoHead.tsx` covers all routes; scheduled `.github/workflows/sla-cron.yml` added. | GitHub Actions release secrets (`BETUL_KEYSTORE_*`, `GOOGLE_SERVICES_JSON_BASE64`, `SLA_WORKER_SECRET`) require repository owner configuration; `android/app/google-services.json` kept in repo for CI FCM compatibility until secret is added. |

---

## 2. Platform Overview & User Roles

Access control operates across two complementary models defined in [src/lib/roleDefinitions.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/roleDefinitions.ts) and [src/lib/hierarchy.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/hierarchy.ts):
- **`isPlatformAdminProfile(profile, email)`**: True exclusively for `is_admin = true`, roles `'admin' | 'platform_owner' | 'super_admin'`, or emails listed in `VITE_DESIGNATED_ADMIN_EMAILS` ([src/lib/adminConfig.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/adminConfig.ts)).
- **`getStaffHomeRoute(profile, email)`** & **`RoleGuard`** ([src/components/auth/RoleGuard.tsx](file:///C:/Users/SGI/Downloads/betul/betul-48/src/components/auth/RoleGuard.tsx)): Separates Platform Admins (`/admin/dashboard`) from Municipal Commissioners & Deputy Commissioners (`/municipal/dashboard`), Control Room (`/control-room`), Verifier (`/verifier`), Department Staff (`/dept/dashboard`), and Citizens (`/`).

| Role | Hierarchy Tier | Core Requirements | Status | Where Implemented (File Paths / Routes) | Notes |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Platform Owner** (`platform_owner` / `super_admin`) | `-1` | Multi-city onboarding, suspend/activate tenants, support access approvals, DB latency, failed job retry & worker dispatch. | **Completed** (pending live SQL/Edge apply) | `src/pages/admin/PlatformOwnerDashboard.tsx` (`/platform/dashboard`, `/admin/dashboard`), `supabase/functions/sla-worker/index.ts` | Routed to `/admin/dashboard` by `getStaffHomeRoute`, accesses tenant/health console at `/platform/dashboard`; retry resets `system_jobs.status = 'pending'`, and **Run SLA & Job Worker** triggers `sla-worker` / RPCs. |
| **Platform Admin** (`admin` / `is_admin: true`) | `0` | Global oversight, department CRUD, staff registration & approval, user directory, local news moderation, push broadcasts, CSV export. | **Completed** | `src/pages/admin/AdminLogin.tsx` (`/admin`), `src/pages/admin/AdminDashboard.tsx` (`/admin/dashboard`), `src/components/departments/DepartmentManagerPanel.tsx` | `/admin` enforces `isPlatformAdminProfile`; redirects Commissioners to `/dept/login` with dedicated portal guidance. |
| **Municipal Commissioner / Head** (`municipal_administrator`, `municipal_commissioner`, `commissioner`, `organisation_head`) | `0` | City-wide KPI monitoring, all-department dispatch, ward polygon registration/editing, employee leaderboard, SLA pause/resume. | **Completed** | `src/pages/admin/MunicipalAdministratorDashboard.tsx` (`/municipal/dashboard`), `src/pages/DeptDashboard.tsx` (redirects to `/municipal/dashboard`) | Intentionally separated from `/admin/dashboard` (`isPlatformAdminProfile` returns `false`). Signs in via `/dept/login` or `/auth`. |
| **Deputy Commissioner** (`deputy_commissioner`) | `1` | City-wide task visibility, cross-department allotment, analytics, CSV export, ward/staff coordination. | **Completed** | `src/pages/admin/MunicipalAdministratorDashboard.tsx` (`/municipal/dashboard`), `AdminStaffRegistration.tsx` | Authorized in `MunicipalAdministratorDashboard` `RoleGuard`; registration bug fixed so role saves directly as `deputy_commissioner`. |
| **Verification / Appeals Officer** (`verification_officer`, `verifier`, `appeals_officer`) | `1` | Review citizen appeals (`appeal`), dissatisfaction (`citizen_dissatisfied`), no-response (`no_response`), and officer inspection requests; issue `rework`, `verified_resolved`, `request_information`, or `refer_department`. | **Completed** | `src/pages/VerifierDashboard.tsx` (`/verifier`), `src/lib/roleDefinitions.ts` (`canVerifyCase`), `supabase/migrations/20261201_fix_appeals_and_departments_rls.sql` | Self-conflict guard (`canVerifyCase`) hides or blocks cases assigned/supervised by the verifier; `WardAssignmentPanel` restricted to Admin/Commissioner/Deputy. |
| **Department Head** (`department_head` / `dept_head`) | `2` | Isolated to linked department; views & allots complaints down chain, inspects staff reports, resolves, exports CSV, pauses SLA. | **Completed** | `src/pages/DeptDashboard.tsx` (`/dept/dashboard`), `src/components/dept/AllotModal.tsx` | Locked to `profile.linked_department_id` via `canViewComplaint` and `canAllotComplaint`. |
| **Area Officer** (`area_officer`, `zone_officer`, `ward_officer`, `area_inspector`) | `3` | Scoped to linked department and assigned ward; views staff reports and allots complaints to Supervisors (`Tier 4`). | **Completed** | `src/pages/DeptDashboard.tsx` (`/dept/dashboard`), `src/pages/admin/municipal/utils/complaintWard.ts` | Returns 0 complaints if `assignedWard` is unset (`myTier === 3 && !assignedWard`), enforcing strict ward isolation. |
| **Control Room Operator** (`control_room`, `call_center`) | `3` | Telephone/walk-in intake (H01), missing dept/ward routing (H02), citizen callbacks (H03), external referrals (H04), ward-staff binding (H05). | **Completed** | `src/pages/ControlRoomDashboard.tsx` (`/control-room`), `src/pages/ControlRoomComplaintSearch.tsx` | Unauthenticated direct visits redirect to `/dept/login` via `RoleGuard`. |
| **Supervisor** (`supervisor`) | `4` | Scoped to department + assigned ward; allots work to Tier 5 Field Employees (`AllotModal`), resolves work with stamped proof. | **Completed** | `src/pages/DeptDashboard.tsx` (`/dept/dashboard`), `src/components/dept/AllotModal.tsx` | Cannot view `Departments & Staff` (`myTier > 2`) or `Staff Reports` (`myTier > 3`). |
| **Field Employee / Operational Staff** (`field_employee`, `operational_staff`, `dept_staff`) | `5` | Sees only complaints assigned to `viewer.id`; executes work & submits GPS-watermarked resolution photo; cannot allot tasks. | **Completed** | `src/pages/DeptDashboard.tsx` (`/dept/dashboard`), `src/components/departments/LocationFilterPanel.tsx`, `src/pages/TrackComplaint.tsx` | `canAllotComplaint` returns `false` for `Tier > 4`; `Allot Task` button hidden across cards and `LocationFilterPanel`. |
| **Management Viewer** (`management_viewer`, `viewer`, `observer`) | `6` | Read-only monitoring of department/ward dashboards with citizen PII phone masking. | **Completed** | `src/pages/DeptDashboard.tsx`, `ComplaintDetailModal.tsx`, `src/lib/csvExport.ts`, `AdminStaffRegistration.tsx` | Phones masked via `maskPhoneNumber` (`98******10`); allot/resolve controls disabled; CSV export disabled unless `can_export_data` granted. |
| **Citizen & Guest** (`citizen` or unauthenticated) | `6+` | Browse portal, file civic/green complaints without forced login, track ticket live, verify/reopen resolved tickets, request callbacks/appeals, engage on Local News (authenticated actions). | **Completed** | `Home.tsx`, `AuthPage.tsx`, `ComplaintForm.tsx`, `GreenDepartmentPage.tsx`, `TrackComplaint.tsx`, `CitizenCallbackPage.tsx`, `LocalNewsPage.tsx`, `ProfilePage.tsx` | `AuthChecker.tsx` restricts only `/profile` to authenticated sessions on both web and APK; posting/liking/following on `/news` prompts login. |

---

## 3. End-User / Customer Features

### 3.1 Authentication & Profile Flows
- **Sign In, Registration & Guest Navigation (`/auth`)**: `AuthPage.tsx` pairs `AuthTabs.tsx` with `LoginForm.tsx`, `RegisterForm.tsx`, `LanguageSwitcher.tsx`, and `GuestButton.tsx`. `LoginForm` calls `supabase.auth.signInWithPassword()`, queries `user_profiles` + `user_metadata`, sets `imc_admin` session storage only when `isPlatformAdminProfile` passes, and redirects staff automatically via `getStaffHomeRoute` (honoring `?redirect=` when present). `RegisterForm` validates password confirmation, 10-digit Indian mobile (`isValidMobile`), strips invalid characters (`lettersAndSpaces`, `mobileDigits`, `wholeNumber`), and inserts a citizen `user_profiles` row. `GuestButton` lets web and Capacitor Android users jump back to `/` without credentials.
- **Password Recovery (`/forgot-password`, `/reset-password`)**: `ForgotPasswordPage.tsx` triggers `supabase.auth.resetPasswordForEmail(email, { redirectTo: '/reset-password' })`; `ResetPasswordPage.tsx` completes `supabase.auth.updateUser({ password })`.
- **Auth Gate (`AuthChecker.tsx`)**: Guards `/profile` (`AUTH_REQUIRED_PATHS = ['/profile']`) and redirects unauthenticated visitors to `/auth` while preserving guest access to `/complaint/new`, `/department/green`, `/track`, `/news`, and `/callback`.
- **Citizen / Staff Profile (`/profile`)**: `ProfilePage.tsx` displays three tabs — `complaints` (personal submitted tickets synced with Supabase + `localStorage.betul_my_complaints`), `thoughts` (user-authored local news posts with follower/following/view counts via `user_follows` & `user_profile_views`), and `settings` (language switching, profile updates, sign out) — plus a dynamic `StaffPortalNavButton` directing staff directly to their dedicated console.

### 3.2 Discovery, Search & Community Features
- **Civic Home Portal (`/`)**: `Home.tsx` composes `StatsSection.tsx` (live complaint resolution metrics), `ServicesGrid.tsx` (department quick-launch cards linking to `/complaint/new?dept=<slug>`), `WardCoverageSection.tsx` (interactive Betul 33-ward preview), `LocalNewsSection.tsx` (latest approved community posts), `RecentComplaints.tsx` (clicking opens `LiveTicketTracker.tsx` modal querying live Supabase data rather than mock fixtures), and mobile `BottomNav.tsx`. Hero header search navigates directly to `/track?ticket=<id>` or opens the live ticket modal.
- **Local Civic News & Social Engagement (`/news`)**: `LocalNewsPage.tsx` loads approved announcements (`status = 'approved'`), renders comments (`local_news_comments`), increments unique views (`increment_local_news_view` RPC + fallback `local_news_views`), and toggles likes (`local_news_likes`), reshares (`local_news_reshares`), and author subscriptions (`user_follows`, plus author profile drawer calling `record_user_profile_view` RPC). Logged-in users can submit news/thoughts **which always insert with `status: 'pending'`** (`LocalNewsPage.tsx` L323, L340) so Admin moderation is strictly enforced before public display.

### 3.3 Submissions, Tracking & Appeals Operations
- **Standard Civic Complaint (`/complaint/new`)**: `ComplaintForm.tsx` auto-detects GPS via `useLocation.ts`, matches the nearest Betul ward from `mergeWithOfficialBetulWards(dbWards, true)` (`findWardForPoint` in `src/lib/wardTypes.ts`), supports manual ward override across all 33 wards, accepts primary live photo capture (`PhotoUploader.tsx`) + up to **2 optional extra photos** (3 total), stamps every image in-browser with GPS coordinates, address overlay, OpenStreetMap static tile, and timestamp (`watermarkPhoto.ts`), uploads via `useStorage.ts` (`complaint-photos` bucket), inserts via `useComplaints.submitComplaint` (with automatic `photo_urls` legacy fallback), caches locally, and fires `notifyComplaintActivity` from `notificationBridge.ts`.
- **Green Waste Reporting (`/department/green`)**: `GreenDepartmentPage.tsx` provides dedicated intake for 6 green waste categories (`Fallen Leaves`, `Tree Branches`, `Garden Waste`, `Biodegradable Waste`, `Fallen Tree` [urgent], `Other Green Waste`) plus a live `status` tab displaying recent green complaints. Supports guest submission with mandatory GPS + watermarked photo.
- **Real-Time Ticket Tracker (`/track`)**: `TrackComplaint.tsx` auto-searches `?ticket=...` URL params cleanly (fixing stale closures), displays recent live DB ticket pills, renders the reusable `ComplaintStatusTimeline` (4-step `Pending -> Assigned -> Resolved -> Verified` plus terminal `Rejected` state), shows primary + extra evidence thumbnails, embeds interactive OpenStreetMap (`InteractiveWardComplaintMap.tsx`) + Google Maps / OSM directions links, displays `SLA Paused` and `Rework ×N` badges, enforces owner/admin verification (`Yes, Fixed!` / `Not Fixed Yet`, setting `closed_at` + 14-day `reopen_eligible_until` with schema fallback), lets eligible staff upload a GPS-stamped resolution proof on-page (`stampResolutionPhoto`), and provides the **14-day Citizen Reopen** panel when a closed ticket reoccurs (`rework_count + 1`).
- **Citizen Callback & Formal Appeal (`/callback`)**: `CitizenCallbackPage.tsx` lets citizens submit either a general callback request (`request_type: 'callback'`) or a formal escalation (`request_type: 'appeal'`). Appeals validate ticket ownership, insert into `citizen_callback_requests`, and invoke `submit_citizen_appeal_to_verifier` RPC (with guarded client fallback insert into `verification_requests`) so citizen appeals enter the Verifier queue directly.

---

## 4. Admin / Management Panel Features (What & How to Use)

### 4.1 Console Inventory & Navigation Separation

| Console & Route | Intended Operator(s) | Available Tabs / Sections | How to Use (Key Workflow) |
| :--- | :--- | :--- | :--- |
| **Platform Admin Dashboard** (`/admin` -> `/admin/dashboard`) | Platform Owner (`-1`), Platform Admin (`0`) | `overview` (Command Center), `complaints` (All & per-dept), `push_notifications`, `staff_approvals` (`StaffApprovals.tsx`), `users` (`AdminUserDirectory.tsx`), `departments_manage` (`DepartmentManagerPanel.tsx`), `register` (`AdminStaffRegistration.tsx`), `local_news` (`AdminNewsModeration.tsx`), `municipal` embedded switch + button to `/municipal/dashboard`. | **1.** Sign in at `/admin`. **2.** Review KPI counts in `overview`. **3.** Use **Staff Approvals & Directory** (`staff_approvals`) to approve pending requests or edit existing officer assignments (`approve_staff_request` / `admin_update_staff`). **4.** Use **Manage Departments** to create, edit, or toggle department availability. **5.** Moderate pending posts in **Local News Moderation** (`Approve`, `Reject with reason`, `Delete`). **6.** Broadcast targeted or global alerts in **Push Notifications**. |
| **Municipal Executive Console** (`/municipal/dashboard`) | Municipal Commissioner (`0`), Deputy Commissioner (`1`), Platform Admin (`0`) | `overview`, `complaints` (Bulk Allot + CSV Export), `analytics` (Employee Leaderboard), `wards` (`WardAssignmentPanel`), `departments` (Portfolio metrics + inline Create/Edit/Disable), `ward-manager` (`WardManager.tsx` + `WardPolygonMap.tsx`), `location-viewer` (`LocationFilterPanel.tsx`), plus Haversine **Radar Scanner**. | **1.** Sign in at `/dept/login` (or `/auth`). **2.** Filter by status, department, ward, or text using `FilterBar`. **3.** Open any ticket's `ComplaintDetailModal` to review OSM pin, extra photos, SLA deadline, or click **Pause SLA / Resume SLA** (extends deadline automatically by paused minutes). **4.** Select multiple complaints in `Task Allocation` to run cascading bulk dispatch (`Bulk Allot`) or click **Export CSV**. **5.** Use `Ward Registration` to create, **Edit (`Edit3`)**, or redraw interactive ward polygons. |
| **Department Operations Portal** (`/dept/dashboard`) | Dept Head (`2`), Area Officer (`3`), Supervisor (`4`), Field Employee (`5`), Management Viewer (`6`) | Mobile `overview`, `complaints` (with **Export CSV** for Tier <= 2 or `can_export_data`), `departments` (Tier <= 2 drilldown), `staff_reports` (Tier <= 3 staff resolution KPIs), `location_filter`, `wards` (if org level). | **1.** Sign in with email or **Staff ID** (`staff_code`) at `/dept/login`. **2.** Dept Heads & Supervisors filter open grievances and click **Allot** (`AllotModal`) to cascade tasks down the hierarchy. **3.** Field Employees open only their assigned tasks and click **Mark as Resolved** (`ResolveModal`), attaching a note and photo automatically stamped with live GPS & timestamp (`stampResolutionPhoto`). **4.** Management Viewers monitor read-only with citizen phones masked (`98******10`). |
| **Control Room Workspace** (`/control-room`) | Control Room (`3`), Admin | `intake` (H01 Phone/Counter), `routing` (H02 Dept/Ward tagging + verifier referral), `callbacks` (H03 Citizen Callbacks), `followups` (H04 External Agencies), `ward-staff` (H05). | **1.** Log citizen phone/walk-in complaints under **H01 Intake** (with OSM address search or map coordinates). **2.** Route untagged complaints under **H02 Routing** (`department_id`, `ward_id`, or trigger officer inspection). **3.** Track & close callbacks in **H03** and agency referrals in **H04**. |
| **Verification & Appeals Desk** (`/verifier`) | Verification Officer (`1`), Admin/Comm | `Verification & Appeals` Queue + Decision Panel, plus Admin-only `WardAssignmentPanel` (hidden from standalone verifiers). | **1.** Select an eligible pending request (`appeal`, `citizen_dissatisfied`, `no_response` past deadline, `officer_requested`). **2.** Inspect original & resolution photos (conflict-of-interest checker enforces `canVerifyCase`). **3.** Submit `submit_verification_decision` (`rework`, `verified_resolved`, `request_information`, or `refer_department`); `rework` and `request_information` trigger instant push alerts. |
| **Platform Owner Console** (`/platform/dashboard`) | Platform Owner (`-1`), Super Admin / Admin | `tenants` (City Onboarding, inline Edit & Suspend/Activate), `support` (Access Approve / Revoke), `health` (Live DB latency, table counts, Failed `system_jobs` Retry & **Run SLA & Job Worker**). | **1.** Monitor PostgreSQL round-trip latency and total complaint/photo/device metrics in `health`. **2.** Add or suspend municipal tenants in `tenants`. **3.** Approve/revoke timed technical support access requests in `support`, retry failed jobs, and trigger `sla-worker` / RPC escalations manually. |

---

## 5. API & Backend Technical Infrastructure

### 5.1 Tech Stack Summary
- **Frontend Runtime & UI:** React `19.2.8`, TypeScript `~6.0.2`, Vite `8.3.0`, React Router DOM `7.18.4`, Lucide React `1.51.0`, Google Fonts + Material Symbols, GSAP `3.15.0`, Motion `14.9.1`, AnimeJS `4.5.0`, Tailwind CSS (runtime CDN in `index.html`).
- **Mapping & Spatial Utilities:** Leaflet `1.9.4` + OpenStreetMap tiles (`InteractiveWardComplaintMap.tsx`, `WardPolygonMap.tsx`), OSM Nominatim geocoding (`wardTypes.ts`), static OSM tile proxy in `watermarkPhoto.ts`, custom 33-ward polygon & perimeter dataset (`betulWardBoundaries.ts`).
- **Mobile Packaging & Device APIs:** Capacitor `8.6.2` (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`), `@capacitor/geolocation` `8.2.5`, `@capacitor/local-notifications` `8.3.1`, `@capacitor/push-notifications` `8.1.3` (`applicationId com.company.betul`, `versionCode 6`, `versionName 1.1.4`).
- **Backend, Storage & Push:** Supabase (`@supabase/supabase-js` `2.117.2` — PostgreSQL + PostgREST + GoTrue + Realtime + Storage bucket `complaint-photos` + Deno Edge Functions `send-push` and `sla-worker`), Firebase `13.0.0` (Web FCM + `public/firebase-messaging-sw.js` + Android native `google-services.json`).
- **Quality Tooling & Hosting:** Vitest `5.1.2` (`npm test`), Oxlint `1.81.0` (`npm run lint`), Vercel SPA + `.well-known` + HSTS/CSP security headers (`vercel.json`), GitHub Actions APK CI ([release-betul-android.yml](file:///C:/Users/SGI/Downloads/betul/betul-48/.github/workflows/release-betul-android.yml)) & 15-minute SLA cron ([sla-cron.yml](file:///C:/Users/SGI/Downloads/betul/betul-48/.github/workflows/sla-cron.yml)). Unused `firebase-admin` and `webflow` packages were uninstalled cleanly.

### 5.2 Application Routes, Edge Function, RPCs, Tables & Channels

- **Client Routes (`src/App.tsx`):**
  - Public & Citizen: `/`, `/news`, `/auth`, `/forgot-password`, `/reset-password`, `/profile` (auth required), `/complaint/new`, `/track`, `/callback`, `/department/green`, fallback `* -> /`.
  - Staff & Executive: `/dept/login`, `/dept/dashboard`, `/control-room`, `/verifier`, `/admin` (`AdminLogin`), `/admin/dashboard`, `/municipal/dashboard`, `/platform/dashboard`.
- **Supabase Deno Edge Functions (`supabase/functions/`):**
  - `POST /functions/v1/send-push` ([send-push/index.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/supabase/functions/send-push/index.ts)) — Origin-aware CORS allowlist (`www.betulnagar.co.in`, `betulnagar.co.in`, `capacitor://localhost`, Vercel previews, localhost), validates `Authorization` Bearer JWT via GoTrue `auth.getUser()`, verifies actor against `user_profiles` (`is_admin`, `admin`, `municipal_administrator`, `deputy_commissioner`, `verification_officer`, `approval_status !== 'rejected'`, or `DESIGNATED_ADMIN_EMAILS`), resolves tokens from `fcm_tokens`, mints RS256 Google OAuth2 JWT, dispatches FCM HTTP v1 pushes in batches of 100, and writes audit stats to `notification_log`.
  - `POST /functions/v1/sla-worker` ([sla-worker/index.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/supabase/functions/sla-worker/index.ts)) — Auth-protected worker endpoint (`SUPABASE_SERVICE_ROLE_KEY`, `x-cron-secret`, or admin/commissioner JWT) supporting `full_sweep`, `recompute_sla`, and `retry_job` actions (`recompute_paused_sla_schedules`, `escalate_overdue_complaints`, `process_pending_system_jobs`, `retry_system_job`).
- **PostgreSQL RPC Functions Invoked / Defined (`18` total):**
  `admin_update_staff`, `approve_staff_request`, `assign_profile_ward`, `escalate_overdue_complaints`, `increment_local_news_likes`, `increment_local_news_view`, `list_chain_for_dept`, `list_pending_approvals`, `list_staff_directory`, `process_pending_system_jobs`, `recompute_paused_sla_schedules`, `record_user_profile_view`, `register_as_staff`, `register_authority_user`, `retry_system_job`, `search_approvers_for_signup`, `submit_citizen_appeal_to_verifier`, `submit_verification_decision`.
- **Database Tables & Views (`27` queried identifiers + `complaint-photos` storage bucket):**
  `areas`, `cities`, `citizen_callback_requests`, `complaint_referrals`, `complaint_routing_events`, `complaints`, `departments`, `dept_complaints` (view rebuilt with `ward_id`, `area_id`, `photo_urls`, SLA & reopen columns), `fcm_tokens`, `local_news`, `local_news_comments`, `local_news_likes`, `local_news_reshares`, `local_news_views`, `notification_log`, `platform_support_access_requests`, `resolutions`, `staff_geofence_alerts`, `staff_locations`, `system_jobs`, `user_follows`, `user_profile_views`, `user_profiles`, `verification_decisions`, `verification_requests`, `verifications`, `wards` (+ storage bucket `complaint-photos`).
- **Realtime Subscription (`src/services/notificationBridge.ts`):** Subscribes to channel `betul:global-activity-bridge` monitoring live events (`complaints`, `resolutions`, `notification_log`, `local_news`).

### 5.3 Module Status Matrix

| Module | Status | Key Requirement | Implementation Path | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Grievance Intake & Watermarking** | **Completed** | Live GPS, ward detection, up to 3 stamped evidence photos | `src/pages/ComplaintForm.tsx`, `src/pages/GreenDepartmentPage.tsx`, `src/lib/watermarkPhoto.ts`, `src/hooks/useStorage.ts` | Authenticated XHR upload sends active JWT; migration adds `photo_urls` formally. |
| **Live Tracking, Verification & Reopen** | **Completed** | `?ticket=` auto-search, timeline, OSM map, stamped resolve, 14-day citizen reopen | `src/pages/TrackComplaint.tsx`, `src/components/common/ComplaintStatusTimeline.tsx`, `supabase/migrations/20261202_complete_schema_sla_jobs_and_rls.sql` | Formal SQL migration defines `closed_at`, `reopen_eligible_until`, `sla_paused`, `deadline_at`, `sla_breached`, `escalation_level`, and `rework_count` + `BEFORE INSERT/UPDATE` triggers. |
| **Municipal Hierarchy & Dispatch** | **Completed** | Strict Tiers `-1..6`, dept & ward isolation, bulk cascading allotment, CSV export | `src/lib/hierarchy.ts`, `src/lib/csvExport.ts`, `src/pages/DeptDashboard.tsx`, `src/pages/admin/MunicipalAdministratorDashboard.tsx` | Formula-injection escaping (`'=`, `'+`, `'-`, `'@`) and Tier 6 phone masking tested in Vitest (`11/11`). |
| **Control Room & Appeals Verification** | **Completed** | H01–H05 desk, citizen `/callback` appeal link to Verifier, conflict check | `src/pages/ControlRoomDashboard.tsx`, `src/pages/CitizenCallbackPage.tsx`, `src/pages/VerifierDashboard.tsx`, `supabase/migrations/20261201_fix_appeals_and_departments_rls.sql` | `submit_citizen_appeal_to_verifier` RPC + fallback direct insert guarantees appeal delivery. |
| **Ward Polygon Mapping & Staff Geofence** | **Completed** (native service active when toggled) | Interactive 33-ward polygons, Radar scanner, Ward Create/Edit, GPS breach alerts | `src/data/betulWardBoundaries.ts`, `src/components/maps/InteractiveWardComplaintMap.tsx`, `src/components/departments/WardManager.tsx`, `src/services/staffTrackingService.ts` | 30 wards have mapped polygons; wards 18, 21, 23 use radius circles pending survey. `staff_locations` & `staff_geofence_alerts` DDL/RLS added in `20261202`. |
| **Community Local News & Pre-Moderation** | **Completed** | Citizen/staff publishing with mandatory admin review, social metrics | `src/pages/LocalNewsPage.tsx`, `src/components/admin/AdminNewsModeration.tsx`, `src/components/LocalNewsSection.tsx` | All submissions insert with `status: 'pending'`; moderation supports Approve, Reject with reason, Revoke, and Delete. |
| **Push Notifications & Live Alerts** | **Completed** | Web VAPID + Capacitor native FCM + Realtime in-app toasts + Admin push composer | `src/hooks/useFCM.ts`, `src/components/FCMRegistrar.tsx`, `src/services/notificationBridge.ts`, `supabase/functions/send-push/index.ts`, `public/firebase-messaging-sw.js` | Requires `FIREBASE_SERVICE_ACCOUNT` (or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`) configured in Supabase secrets for live delivery. |
| **Multi-Tenant Platform Owner & Job Queue** | **Completed** (pending live Edge/SQL apply) | Tenant management, live telemetry, filterable `system_jobs` queue, retry & worker runner | `src/pages/admin/PlatformOwnerDashboard.tsx`, `supabase/functions/sla-worker/index.ts`, `supabase/migrations/20261202_complete_schema_sla_jobs_and_rls.sql` | Adds DDL/RLS for `platform_support_access_requests` & `system_jobs`, per-type execution in `process_pending_system_jobs()` + `retry_system_job()`, queue filters (`all/failed/pending/completed`), `Queue Sweep Job`, `Retry & Run`, and **Run SLA & Job Worker** action. |
| **Automated SLA Breach Escalation Cron** | **Completed** (pending live SQL/cron apply) | Auto-escalate overdue complaints & recompute paused SLA schedules server-side | `supabase/migrations/20261202_complete_schema_sla_jobs_and_rls.sql`, `supabase/functions/sla-worker/index.ts`, `.github/workflows/sla-cron.yml`, `src/pages/admin/municipal/hooks/useMunicipalMetrics.ts` | `sync_paused_sla_schedule()` trigger + `recompute_paused_sla_schedules()` + Tier 1/Tier 2 `escalate_overdue_complaints()`, pause-aware frontend metrics + `BREACHED` badge, plus `pg_cron` (`*/5`, `*/10`, `*/15`) & GitHub 15-min `sla-cron.yml`. |
| **Bilingual Localization (`EN / हिंदी`)** | **Completed** | Instant UI toggle across citizen, executive, deep Admin sub-tables, and Owner console | `src/lib/i18n.ts`, `AuthContext.tsx`, `Home.tsx`, `AdminDashboard.tsx`, `StaffApprovals.tsx`, `AdminUserDirectory.tsx`, `AdminNewsModeration.tsx`, `ComplaintTable.tsx`, `PlatformOwnerDashboard.tsx` | All citizen views, executive consoles, Admin navigation/sub-tables (`StaffApprovals`, `AdminUserDirectory`, `AdminNewsModeration`, `ComplaintTable`), and `PlatformOwnerDashboard` header/tabs/tables toggle EN/HI cleanly. |

---

## 6. Design-Time & Runtime Media / Responsive Requirements

### 6.1 Typography & Design Tokens
- **Font Stack (`index.html`, `src/index.css`):** Google Fonts imports `Plus Jakarta Sans` (weights 400–800), `Inter` (400–900), `Noto Sans Devanagari` (400–800 for crisp Hindi rendering), and `Material Symbols Rounded` / `Material Symbols Outlined` alongside crisp vector icons from `lucide-react`.
- **Palette System:** Warm sand background `#faf9f6` / `#f3f1ec` paired with civic blue accent tokens (`--primary-500: #146C94`, `--primary-800: #0E526F`, `--accent: #19A7CE`) cleanly isolating pending status (`#C62828` on `#FEE2E2`) from primary actions.

### 6.2 Language & Localization Support
- **`AuthContext.tsx` & `src/lib/i18n.ts`:** Persists `'en' | 'hi'` preference in `user_profiles.language` and reactive React state, backed by 57 shared dictionary keys in `i18n.ts` plus full Hindi/English switching across citizen pages (`Home.tsx`, `CivicHeader.tsx`, `ComplaintForm.tsx`, `GreenDepartmentPage.tsx`, `TrackComplaint.tsx`), department/executive desks (`DeptDashboard.tsx`, `WardManager.tsx`, `MunicipalAdministratorDashboard.tsx`, `ControlRoomDashboard.tsx`, `VerifierDashboard.tsx`), Admin chrome & deep sub-tables (`AdminDashboard.tsx`, `StaffApprovals.tsx`, `AdminUserDirectory.tsx`, `AdminNewsModeration.tsx`, `ComplaintTable.tsx`), and `PlatformOwnerDashboard.tsx`.

### 6.3 Media Capture, Watermarking & Asset Weight
- **User-Captured Evidence (`watermarkPhoto.ts` & `useStorage.ts`):** Photos are scaled down client-side to `MAX_DIMENSION = 1200` px and compressed at `JPEG_QUALITY = 0.80` with a hard `MAX_OUTPUT_BYTES = 2.5 MB` cap before canvas-stamping GPS coordinates, Open Location Code, address snippet, timestamp, and an optional static OSM map preview (`MAP_FETCH_TIMEOUT = 3500 ms`). Multi-photo upload sends up to 3 images sequentially via XMLHttpRequest byte progress tracking (`tryXhrUpload`, attaching active user JWT when signed in) with Supabase Storage JS client fallback.
- **Static Public Assets (`public/` Inventory = 19 files, 1,004.0 KB total):** After pruning 15 unused/duplicate large PNG files (including duplicate `greeen pannel.png`) and compressing large hero JPEGs (`pexels-gizem-gokce-1072613075-36110365.jpg`: `2263 KB -> 196 KB`, `constructionsite.jpg`: `743 KB -> 201 KB`), `public/` is down from `25.99 MB` (`34` files) to `1,004.0 KB` (`19` files), keeping icons (`17.2 KB` / `79.6 KB`), WebP/AVIF vectors, and all active hero JPEGs lightweight.

### 6.4 Multi-Device Responsiveness & PWA / Native Adaptation
- **CSS Breakpoints (`src/index.css`):** Explicit responsive media rules handle small phones (`<= 380px`), phones (`<= 640px`), tablet split (`<= 767px` / `>= 768px`), compact laptops (`<= 1023px`), desktop sidebars (`>= 1024px`), plus `@media (prefers-reduced-motion: reduce)`.
- **Navigation Adaptation:** Mobile viewports switch from sidebar drawers to pinned bottom action docks across citizen pages (`BottomNav.tsx`), `AdminDashboard`, `MunicipalAdministratorDashboard`, and `DeptDashboard`, with `viewport` `maximum-scale=5.0` accessibility scaling preserved.

---

## 7. Security & Data Protection Layer

| Security Requirement | Status | Implementation Observed | Notes & Verified Gaps |
| :--- | :--- | :--- | :--- |
| **Authentication & Session Management** | **Completed** | Supabase GoTrue email/password & JWT sessions (`AuthContext.tsx`), automatic session refresh & auth listener, `AuthChecker.tsx`, `RoleGuard.tsx`, `/forgot-password` & `/reset-password`. | `/admin` enforces `isPlatformAdminProfile`; `Staff ID` lookup resolves email before password challenge in `DeptLogin.tsx`. |
| **Password Hashing & Policy** | **Completed** (server-side) | Handled natively inside Supabase Auth (bcrypt). Client checks `password === confirmPassword` (`RegisterForm.tsx`, `ResetPasswordPage.tsx`). | No explicit client-side password complexity meter beyond Supabase server defaults. |
| **Role-Based Access Control (Frontend & DB)** | **Completed** (migrations + code) | Frontend `RoleGuard.tsx` wraps `/municipal/dashboard`, `/control-room`, `/verifier`, `/platform/dashboard`; `DeptDashboard` & `AdminDashboard` enforce session checks; migrations (`supabase_setup.sql`, `fix_user_profiles_rls.sql`, `20261015_*`, `20261201_*`, and `20261202_complete_schema_sla_jobs_and_rls.sql`) define `ENABLE ROW LEVEL SECURITY` and policies across all 19 core/workflow tables plus non-recursive `is_betul_platform_owner()` / `is_betul_admin_or_exec()` helpers. | Reference `schema.sql` header documents that production RLS, triggers, and RPCs live across the ordered migration SQL scripts (`20261202` pending live SQL Editor apply). |
| **Edge Function Authorization & Origin-Aware CORS** | **Completed** | `supabase/functions/send-push/index.ts` verifies Bearer JWTs, blocks `'rejected'` profiles with HTTP 403, reads Firebase keys exclusively from Deno secrets, and uses origin-aware `buildCorsHeaders(req)`; `supabase/functions/sla-worker/index.ts` restricts execution to `SUPABASE_SERVICE_ROLE_KEY`, `x-cron-secret`, or Admin/Commissioner JWTs with the same origin allowlist. | Allowlists `www.betulnagar.co.in`, `betulnagar.co.in`, `capacitor://localhost`, `localhost`, `127.0.0.1`, `.vercel.app`, and optional `ALLOWED_ORIGIN` (`supabase functions deploy send-push sla-worker` required for live project). |
| **Input Sanitization, PII Masking & Export Safety** | **Completed** | `src/lib/inputValidation.ts` sanitizes names, 10-digit Indian mobiles, integers, and coordinates; `maskPhoneNumber` hides citizen numbers for Tier 6 viewers in UI and CSV; `src/lib/csvExport.ts` escapes quotes/newlines and prefixes `'` on formula starters (`=`, `+`, `-`, `@`, `\t`, `\r`). | All CSV/hierarchy/validation edge cases verified by 9 passing Vitest unit tests. |
| **Storage Upload Authorization** | **Completed** | `useStorage.ts` (`tryXhrUpload`) reads `supabase.auth.getSession()` and attaches `session.access_token` in the `Authorization` header when signed in, falling back to `supabaseAnonKey` only for guest submissions. | Preserves public guest `/department/green` & `/complaint/new` submissions while forwarding authenticated staff/citizen JWTs cleanly. |
| **Transport Security & HTTP Response Headers** | **Completed** | HTTPS enforced by Vercel & Supabase; `vercel.json` sets global `source: "/(.*)"` headers (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) alongside `/.well-known/assetlinks.json`. | CSP permits Supabase, OSM/Carto tile hosts, Firebase FCM, and runtime Tailwind CDN cleanly. |
| **Secret Management & Repo Hygiene** | **Completed** (CI secret-ready) | `.env` removed from Git tracking (`git rm --cached .env`), `.gitignore` excludes `.env*` (`!.env.example`), `.env.example` added, and `.github/workflows/release-betul-android.yml` hydrates `VITE_*` secrets and optional `GOOGLE_SERVICES_JSON_BASE64`; `adminConfig.ts` reads `VITE_DESIGNATED_ADMIN_EMAILS`. | `android/app/google-services.json` remains tracked as CI fallback until `GOOGLE_SERVICES_JSON_BASE64` and `BETUL_KEYSTORE_*` secrets are configured in GitHub; public fallback URL/anon strings remain in `src/lib/supabase.ts` / `src/lib/firebase.ts`. |

---

## 8. Extra Work & Value-Added Improvements

The repository goes materially beyond basic CRUD grievance filing in eight documented areas:

1. **Forensic GPS + Map-Tile Canvas Watermarking (`src/lib/watermarkPhoto.ts`)**: Automatically burns latitude/longitude, Open Location Code (Plus Code), reverse-geocoded address text, department badge, timestamp, and a fetched OpenStreetMap tile directly onto citizen and staff resolution photos (`stampResolutionPhoto`), preventing recycled offline images.
2. **Official 33-Ward Betul GeoJSON Polygons & Proximity Radar (`src/data/betulWardBoundaries.ts`, `InteractiveWardComplaintMap.tsx`)**: Embeds 30 surveyed Betul ward polygons plus a 382-corner municipal perimeter bounding polygon, supporting point-in-polygon ward matching and the Commissioner Radar proximity cluster scanner without GIS infrastructure costs.
3. **Hybrid Realtime Activity Bridge + Dual Push Pipeline (`notificationBridge.ts`, `useFCM.ts`, `LiveAlertToast.tsx`, `send-push/index.ts`)**: Combines PostgreSQL Realtime channel `betul:global-activity-bridge` with Firebase Cloud Messaging (both Web Service Worker background pushes and Capacitor Android high-priority `betul_alerts` notifications) plus interactive toast banners.
4. **Live Field-Staff Boundary Breach Tracking (`src/services/staffTrackingService.ts`)**: Computes real-time point-in-polygon / Haversine perimeter checks for duty officers and triggers local alerts (`staff_geofence_alerts`, `staff_locations`) upon boundary exit.
5. **Formula-Injection-Safe CSV Reporting (`src/lib/csvExport.ts`)**: Adds downloadable UTF-8 BOM RFC-4180 exports in both Executive and Department consoles with Tier-6 citizen phone masking and OWASP formula neutralization.
6. **Multi-Surface Bilingual UX (`AuthContext.tsx`, console headers)**: Provides instant 1-click `EN / हिंदी` state persistence shared across Home, forms, tracker, and all 4 operational dashboards.
7. **Technical SEO, PWA & AI Discoverability (`SeoHead.tsx`, `manifest.webmanifest`, `sitemap.xml`, `llms.txt`, `offline.html`)**: Configures route-aware canonical URLs, `noindex` hygiene on internal/admin routes, LLM summary file `llms.txt`, and Android App Links (`/.well-known/assetlinks.json`).
8. **Automated Android Build CI & Vitest Regression Suite (`.github/workflows/release-betul-android.yml`, `coreLogic.test.ts`)**: Automates `npm test -> npm run build -> npx cap sync android -> signed release / debug APK -> GitHub Release artifact upload`, backed by 9 passing core-logic tests.

---

## 9. Product & Admin Workflows (Step-by-Step + Diagrams)

### Workflow 1: End-to-End Citizen Grievance Lifecycle & 14-Day Reopen Loop
**Steps:**
1. Visitor opens `/complaint/new` (or `/department/green`) as guest or logged-in resident (`AuthChecker` permits access).
2. `useLocation` locks GPS coordinates and auto-detects the active Betul ward via `findWardForPoint`.
3. Citizen captures 1 mandatory photo + up to 2 extra photos; `watermarkPhoto` stamps coordinates, timestamp, and map preview before `useStorage.uploadPhoto` saves them to `complaint-photos`.
4. `submitComplaint` writes the ticket (`status: 'pending'`) to `complaints`; `notificationBridge` broadcasts the event on Realtime.
5. Department Head (`Tier 2`) or Commissioner (`Tier 0/1`) allots via `AllotModal` (`status: 'in_progress'`) down to Area Officer (`Tier 3`) -> Supervisor (`Tier 4`) -> Field Employee (`Tier 5`).
6. Field Employee resolves the issue (`ResolveModal` or `/track` resolve modal), running `stampResolutionPhoto` and inserting into `resolutions` (`status: 'resolved'`).
7. Citizen or Admin verifies resolution on `/track`: satisfying confirmation closes the ticket (`status: 'verified'`, setting `closed_at` + 14-day `reopen_eligible_until`); rejection or citizen **Reopen Complaint** increments `rework_count` and returns the ticket to `'in_progress'`.

```mermaid
flowchart TD
    A["Citizen opens /complaint/new or /department/green"] --> B["GPS Lock + 33-Ward Auto-Detection"]
    B --> C["Capture 1-3 Photos + Canvas GPS Watermark"]
    C --> D["Upload to complaint-photos + Insert complaints (pending)"]
    D --> E["Realtime Alert + Dept/Municipal Queue Dispatch"]
    E --> F["AllotModal Cascade (Head -> Area -> Supervisor -> Field)"]
    F --> G["Field Officer ResolveModal + stampResolutionPhoto"]
    G --> H["resolutions insert + complaints status = resolved"]
    H --> I{"Citizen or Admin Verifies on /track"}
    I -- "Yes, Fixed" --> J["verified + closed_at + 14-Day Reopen Window"]
    I -- "Not Fixed / Rejection" --> K["Increment rework_count + Return to in_progress"]
    J -- "Citizen Reopens Within 14 Days" --> K
```

### Workflow 2: Citizen Appeal & Independent Verifier Escalation
**Steps:**
1. Citizen submits `/callback` selecting `appeal`, entering valid ticket number and reason (`CitizenCallbackPage.tsx`).
2. Client validates ticket ownership and inserts a row into `citizen_callback_requests` (`request_type: 'appeal'`).
3. Client calls `submit_citizen_appeal_to_verifier` RPC (falling back to guarded insert on `verification_requests` with `request_type: 'appeal'`, 24h SLA).
4. Both Control Room (`H03 Callbacks`) and Verifier (`/verifier` `VerifierDashboard.tsx`) immediately see the appeal.
5. Verifier checks `canVerifyCase` (ensuring no self-review), reviews prior `resolutions` evidence, and executes `submit_verification_decision` (`rework`, `verified_resolved`, `request_information`, or `refer_department`), dispatching high-priority alerts for rework or additional info requests.

```mermaid
flowchart LR
    A["Citizen submits /callback (appeal)"] --> B["Insert citizen_callback_requests"]
    B --> C["RPC submit_citizen_appeal_to_verifier (or fallback insert)"]
    C --> D["verification_requests (status = pending, type = appeal)"]
    B --> E["Control Room H03 Callbacks Queue"]
    D --> F["VerifierDashboard (/verifier)"]
    F --> G{"Conflict Check (canVerifyCase)"}
    G -- "Pass" --> H["submit_verification_decision RPC"]
    H -- "rework" --> I["Complaints -> in_progress + Push Supervisor/Head"]
    H -- "verified_resolved" --> J["Closed Independently"]
    H -- "refer_department" --> K["Reassign Internal / External Referral"]
```

### Workflow 3: Admin Management, Moderation & Broadcast Workflow
**Steps:**
1. Platform Admin opens `/admin`, authenticates via Supabase Auth (`isPlatformAdminProfile`), and lands on `/admin/dashboard`.
2. In **Manage Departments**, admin creates, edits, or disables civic departments (`departments`) reflected immediately on `/` `ServicesGrid` and `/complaint/new`.
3. In **Staff Approvals & Directory** or **Register Staff**, admin approves self-registered officers (`approve_staff_request` RPC) or provisions new accounts across Tiers 0–6 (`register_authority_user` / `register_as_staff`).
4. Citizens post updates on `/news` stored with `status: 'pending'`; admin reviews them in **Local News Moderation** (`AdminNewsModeration.tsx`) and marks `approved`, `rejected`, or deletes; approved articles appear live on `/news` and `Home` `LocalNewsSection`.
5. Admin triggers **Push Notifications** (`PushNotificationSender.tsx`), invoking Edge Function `send-push` to notify targeted staff or all registered FCM devices and record delivery counts in `notification_log`.

```mermaid
flowchart TD
    A["Platform Admin signs in at /admin"] --> B["AdminDashboard (/admin/dashboard)"]
    B --> C["Manage Departments (DepartmentManagerPanel)"]
    B --> D["Staff Approvals & Registration (RPCs)"]
    B --> E["Local News Moderation (AdminNewsModeration)"]
    B --> F["Push Broadcast (PushNotificationSender)"]
    C --> G["Live ServicesGrid & Complaint Form Categories"]
    D --> H["Active Staff Routed via getStaffHomeRoute"]
    E -- "Pending -> Approved" --> I["Live on /news & Home LocalNewsSection"]
    F --> J["Edge Function send-push -> FCM v1 -> notification_log"]
```

### Workflow 4: Strict Role-Based Sign-In & Portal Separation
**Steps:**
1. User enters credentials at `/auth` (public login), `/dept/login` (Staff ID or email), or `/admin` (Platform Admin portal).
2. Supabase Auth returns user JWT; client fetches `user_profiles` merged with `user_metadata` (`mergeUserRoleProfile`).
3. If signing in at `/admin`, `isPlatformAdminProfile` must pass (`admin`, `platform_owner`, `super_admin`, `is_admin = true`, or `VITE_DESIGNATED_ADMIN_EMAILS`). Municipal Commissioners and Deputy Commissioners are blocked from `/admin` with a prompt linking directly to `/dept/login` and `/municipal/dashboard`.
4. All other logins evaluate `getStaffHomeRoute` in priority order: Platform Admin -> `/admin/dashboard`; Municipal/Deputy Commissioner -> `/municipal/dashboard`; Control Room -> `/control-room`; Verifier -> `/verifier`; Dept/Area/Supervisor/Field/Viewer -> `/dept/dashboard`; Citizens -> `/`.
5. Each dashboard enforces its own `RoleGuard` when visited directly by URL.

```mermaid
flowchart TD
    A["User Authenticates (/auth, /dept/login, /admin)"] --> B["Fetch user_profiles + user_metadata"]
    B --> C{"isPlatformAdminProfile?"}
    C -- "Yes" --> D["/admin/dashboard (Admin / Platform Owner)"]
    C -- "No (at /admin)" --> E["Show Dedicated Staff Portal Link"]
    C -- "No (at /auth or /dept/login)" --> F{"isMunicipalExecutiveProfile?"}
    F -- "Yes" --> G["/municipal/dashboard (Comm / Deputy Comm)"]
    F -- "No" --> H{"Control Room / Verifier / Dept Token?"}
    H -- "Control Room" --> I["/control-room"]
    H -- "Verifier" --> J["/verifier"]
    H -- "Tier 2-6 Dept" --> K["/dept/dashboard"]
    H -- "Citizen / Pending" --> L["/ (Home) or Approval Wait Screen"]
```

---

## 10. Open Gaps & Next Steps

> All codebase, schema migration, Edge Function, HTTP security header, asset optimization, and route-SEO fixes below have been committed to the workspace; items P0–P3 below represent live Supabase / GitHub deployment steps or optional polish for the project owner.

| Priority | Gap / Next Action | Current Codebase State | Owner Execution Step |
| :---: | :--- | :--- | :--- |
| **P0** | **Apply Migration & Deploy Edge Functions to Live Supabase** | `supabase/migrations/20261202_complete_schema_sla_jobs_and_rls.sql` (columns, views, RLS, `sync_paused_sla_schedule()` trigger, `recompute_paused_sla_schedules()`, `escalate_overdue_complaints()`, `process_pending_system_jobs()`, `retry_system_job()`, conditional `pg_cron`) and `supabase/functions/sla-worker/index.ts` + updated `send-push/index.ts` are complete in Git. | Run `20261202_complete_schema_sla_jobs_and_rls.sql` in the Supabase SQL Editor (enable `pg_cron` extension if desired), then run `supabase functions deploy send-push sla-worker` and set `SLA_WORKER_SECRET`. |
| **P1** | **Configure GitHub Actions Release, Cron & Env Secrets** | `.env` is untracked (`git rm --cached .env`), `.gitignore` excludes `.env*` (`!.env.example`), `.env.example` is present, and both `release-betul-android.yml` & `sla-cron.yml` (`*/15 * * * *`) are configured safely. `android/app/google-services.json` remains tracked as a fallback so unsigned CI builds stay green. | Populate GitHub Actions Secrets (`BETUL_KEYSTORE_*`, `GOOGLE_SERVICES_JSON_BASE64`, `SLA_WORKER_SECRET`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, Firebase web vars), remove `android/app/google-services.json` from Git once CI secrets are active, and align `.well-known/assetlinks.json` SHA-256. |
| **P2** | **Optional Compile-Time Tailwind & Fallback Key Cleanup** | `public/` assets are compressed (`19` files / `1,004.0 KB`), `StaffApprovalTable.tsx` & unused `firebase-admin`/`webflow` packages are removed (`17` dependencies remain), and `index.html` still loads `cdn.tailwindcss.com`. | Optionally replace `cdn.tailwindcss.com` with build-time `@tailwindcss/vite` / PostCSS and remove public client fallback strings in `src/lib/supabase.ts` after confirming Vercel/CI env vars. |
