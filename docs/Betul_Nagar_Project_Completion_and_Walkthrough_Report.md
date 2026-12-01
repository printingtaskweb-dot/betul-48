# Betul Nagar — Project Completion, Architecture & Feature Walkthrough Report

**Codebase Audited:** `c:\Users\SGI\Downloads\betul\betul-48` (`imc-311-portal` v`1.1.3`)  
**Target Domain & Android App:** `https://www.betulnagar.co.in` | `com.company.betul` (`versionCode 5`, `versionName 1.1.3`)  
**Audit Date:** December 1, 2026 | **Branch Baseline:** `main` (`9c88ff1`)  
**Automated Checks Verified:** Vitest `9/9` passing (`src/lib/__tests__/coreLogic.test.ts`), `tsc -b && vite build` clean (`1.30s`), `oxlint` `0` errors across modified modules.

---

## 1. Executive Summary & Layer Completion

**Betul Nagar** is a multi-role municipal grievance redressal, ward-geofencing, local community news, and field-operations platform built on **React 19 + TypeScript + Vite**, wrapped for Android with **Capacitor 8**, and backed by **Supabase** (PostgreSQL, PostgREST, GoTrue Auth, Storage, Realtime, Deno Edge Functions) plus **Firebase Cloud Messaging (FCM v1)**.

Cross-checking the active repository against the functional baseline in `Betul-48_Civic_App_—_Complete_Feature_&_Button_Flow_Guide.docx` puts **overall project completion at ~88%**. Core citizen reporting, live ticket tracking, hierarchical complaint dispatch, pre-moderated local news, appeals routing, FCM notifications, multi-photo evidence, CSV formula-safe export, and Playwright/Vitest verification primitives are **Completed**. The remaining ~12% gap consists of optional PostgreSQL schema columns (`photo_urls`, `sla_paused`, `reopen_eligible_until`, `can_export_data`, `rework_count`, `closed_at`) currently handled with client-side fallbacks, unimplemented background queue workers (`system_jobs`) and server-side SLA escalation crons, hosting security headers (`vercel.json`), repo secret hygiene (`.env` tracked in Git), and unoptimized static images in `public/` (`25.99 MB`).

| Platform Layer | Completion % | Status Summary | Scope Covered | Key Gaps |
| :--- | :---: | :--- | :--- | :--- |
| **Frontend / Public UI** | **92%** | **Completed** (minor partial polish) | Public landing (`Home.tsx`), guest-open grievance filing (`/complaint/new`, `/department/green`), live GPS + 33-ward auto-detection, up to 3 watermarked photos, `/track` live timeline & 14-day reopen, `/callback` appeals, `/news` social feed, `/profile`, responsive mobile dock & PWA assets. | Runtime Tailwind CDN (`index.html`), `public/` unoptimized raster assets (`25.99 MB`), `/news` profile/likes require login on actions while `SeoHead.tsx` omits routes `/control-room`, `/verifier`, `/platform/dashboard`. |
| **Admin Panel & Municipal Consoles** | **90%** | **Completed** (partial i18n & worker ops) | Six dedicated staff surfaces: `/admin/dashboard` (8 tabs incl. `DepartmentManagerPanel`, `AdminNewsModeration`, `StaffApprovals`, `AdminUserDirectory`, `PushNotificationSender`), `/municipal/dashboard` (7 tabs + Radar scanner + Ward edit), `/dept/dashboard`, `/control-room` (H01–H05), `/verifier`, and `/platform/dashboard`. Bilingual `EN / हिंदी` header toggles across all consoles. | `PlatformOwnerDashboard` `system_jobs` retries flip status in DB without a background consumer; deep sub-tables inside Admin/Municipal tabs remain mostly English; unused `src/components/admin/StaffApprovalTable.tsx` still sits on disk. |
| **Backend API, RPCs & Database** | **82%** | **Partially Completed** | 14 PostgreSQL RPC functions, 28 queried tables/views, Supabase Storage `complaint-photos`, `betul:global-activity-bridge` Realtime channel, Deno Edge Function `send-push` (OAuth2 RS256 JWT + batched FCM v1), 27 `ENABLE ROW LEVEL SECURITY` / 77 `CREATE POLICY` statements across migration scripts. | No `.sql` migration file yet creates optional `photo_urls`, `sla_paused`, `sla_paused_at`, `total_pause_duration_minutes`, `rework_count`, `closed_at`, `reopen_eligible_until`, or `can_export_data` (hooks degrade gracefully); no cron worker for SLA breach escalation; `schema.sql` omits RLS policies. |
| **Hosting, Performance, Mobile & SEO** | **84%** | **Partially Completed** | Route-level `React.lazy()` code splitting across all 19 pages, Vercel SPA rewrite & Android App Links (`assetlinks.json`), `SeoHead.tsx` canonical & meta tags, `sitemap.xml`, `robots.txt`, `llms.txt`, `capacitor.config.ts`, GitHub Actions APK CI (`.github/workflows/release-betul-android.yml`), Vitest unit test suite. | Missing CSP / HSTS / `X-Frame-Options` headers in `vercel.json`; `.env` and `android/app/google-services.json` tracked in Git; GitHub Actions `BETUL_KEYSTORE_*` signing secrets unverified in CI until configured by repo owner; duplicate large PNGs in `public/`. |

---

## 2. Platform Overview & User Roles

Access control operates across two complementary models defined in [src/lib/roleDefinitions.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/roleDefinitions.ts) and [src/lib/hierarchy.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/hierarchy.ts):
- **`isPlatformAdminProfile(profile, email)`**: True exclusively for `is_admin = true`, roles `'admin' | 'platform_owner' | 'super_admin'`, or emails listed in `VITE_DESIGNATED_ADMIN_EMAILS` ([src/lib/adminConfig.ts](file:///C:/Users/SGI/Downloads/betul/betul-48/src/lib/adminConfig.ts)).
- **`getStaffHomeRoute(profile, email)`** & **`RoleGuard`** ([src/components/auth/RoleGuard.tsx](file:///C:/Users/SGI/Downloads/betul/betul-48/src/components/auth/RoleGuard.tsx)): Separates Platform Admins (`/admin/dashboard`) from Municipal Commissioners & Deputy Commissioners (`/municipal/dashboard`), Control Room (`/control-room`), Verifier (`/verifier`), Department Staff (`/dept/dashboard`), and Citizens (`/`).

| Role | Hierarchy Tier | Core Requirements | Status | Where Implemented (File Paths / Routes) | Notes |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Platform Owner** (`platform_owner` / `super_admin`) | `-1` | Multi-city onboarding, suspend/activate tenants, support access approvals, DB latency & failed job retry. | **Completed** (job runner **Partially Completed**) | `src/pages/admin/PlatformOwnerDashboard.tsx` (`/platform/dashboard`, `/admin/dashboard`) | Routed to `/admin/dashboard` by `getStaffHomeRoute`, accesses tenant/health console at `/platform/dashboard`. Retry button resets `system_jobs.status = 'pending'`. |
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
| **Platform Owner Console** (`/platform/dashboard`) | Platform Owner (`-1`), Super Admin / Admin | `tenants` (City Onboarding, inline Edit & Suspend/Activate), `support` (Access Approve / Revoke), `health` (Live DB latency, table counts, Failed `system_jobs` Retry). | **1.** Monitor PostgreSQL round-trip latency and total complaint/photo/device metrics in `health`. **2.** Add or suspend municipal tenants in `tenants`. **3.** Approve/revoke timed technical support access requests in `support` and retry failed jobs. |

---

## 5. API & Backend Technical Infrastructure

### 5.1 Tech Stack Summary
- **Frontend Runtime & UI:** React `19.2.8`, TypeScript `~6.0.2`, Vite `8.3.0`, React Router DOM `7.18.4`, Lucide React `1.51.0`, Google Fonts + Material Symbols, GSAP `3.15.0`, Motion `14.9.1`, AnimeJS `4.5.0`, Tailwind CSS (runtime CDN in `index.html`).
- **Mapping & Spatial Utilities:** Leaflet `1.9.4` + OpenStreetMap tiles (`InteractiveWardComplaintMap.tsx`, `WardPolygonMap.tsx`), OSM Nominatim geocoding (`wardTypes.ts`), static OSM tile proxy in `watermarkPhoto.ts`, custom 33-ward polygon & perimeter dataset (`betulWardBoundaries.ts`).
- **Mobile Packaging & Device APIs:** Capacitor `8.6.2` (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`), `@capacitor/geolocation` `8.2.5`, `@capacitor/local-notifications` `8.3.1`, `@capacitor/push-notifications` `8.1.3` (`applicationId com.company.betul`, `versionCode 5`, `versionName 1.1.3`).
- **Backend, Storage & Push:** Supabase (`@supabase/supabase-js` `2.117.2` — PostgreSQL + PostgREST + GoTrue + Realtime + Storage bucket `complaint-photos` + Deno Edge Function `send-push`), Firebase `13.0.0` (Web FCM + `public/firebase-messaging-sw.js` + Android native `google-services.json`).
- **Quality Tooling & Hosting:** Vitest `5.1.2` (`npm test`), Oxlint `1.81.0` (`npm run lint`), Vercel SPA + `.well-known` headers (`vercel.json`), GitHub Actions APK CI (`.github/workflows/release-betul-android.yml`). *(Note: `firebase-admin` `14.5.0` and `webflow` `0.0.1-security.1` are present in `package.json` dependencies without active browser usage.)*

### 5.2 Application Routes, Edge Function, RPCs, Tables & Channels

- **Client Routes (`src/App.tsx`):**
  - Public & Citizen: `/`, `/news`, `/auth`, `/forgot-password`, `/reset-password`, `/profile` (auth required), `/complaint/new`, `/track`, `/callback`, `/department/green`, fallback `* -> /`.
  - Staff & Executive: `/dept/login`, `/dept/dashboard`, `/control-room`, `/verifier`, `/admin` (`AdminLogin`), `/admin/dashboard`, `/municipal/dashboard`, `/platform/dashboard`.
- **Supabase Deno Edge Function (`supabase/functions/send-push/index.ts`):**
  - `POST /functions/v1/send-push` — Validates `Authorization` Bearer JWT via GoTrue `auth.getUser()`, verifies actor against `user_profiles` (`is_admin`, `admin`, `municipal_administrator`, `deputy_commissioner`, `verification_officer`, `approval_status !== 'rejected'`, or `DESIGNATED_ADMIN_EMAILS`), resolves target tokens from `fcm_tokens`, mints RS256 Google OAuth2 JWT using `FIREBASE_SERVICE_ACCOUNT` / `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`, dispatches FCM HTTP v1 pushes in batches of 100 (`android.priority: 'HIGH'`, `webpush.notification.tag: 'betul-311-alert'`), and writes audit stats to `notification_log`.
- **PostgreSQL RPC Functions Invoked in `src/` (14 total):**
  `admin_update_staff`, `approve_staff_request`, `assign_profile_ward`, `increment_local_news_likes`, `increment_local_news_view`, `list_chain_for_dept`, `list_pending_approvals`, `list_staff_directory`, `record_user_profile_view`, `register_as_staff`, `register_authority_user`, `search_approvers_for_signup`, `submit_citizen_appeal_to_verifier`, `submit_verification_decision`.
- **Database Tables & Views Queried (28 identifiers):**
  `areas`, `cities`, `citizen_callback_requests`, `complaint_referrals`, `complaint_routing_events`, `complaints`, `departments`, `dept_complaints` (view), `fcm_tokens`, `local_news`, `local_news_comments`, `local_news_likes`, `local_news_reshares`, `local_news_views`, `notification_log`, `platform_support_access_requests`, `resolutions`, `staff_geofence_alerts`, `staff_locations`, `system_jobs`, `user_follows`, `user_profile_views`, `user_profiles`, `verification_decisions`, `verification_requests`, `verifications`, `wards` (+ storage bucket `complaint-photos`).
- **Realtime Subscription (`src/services/notificationBridge.ts`):** Subscribes to channel `betul:global-activity-bridge` monitoring live events (`complaints`, `resolutions`, `notification_log`, `local_news`).

### 5.3 Module Status Matrix

| Module | Status | Key Requirement | Implementation Path | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Grievance Intake & Watermarking** | **Completed** | Live GPS, ward detection, up to 3 stamped evidence photos | `src/pages/ComplaintForm.tsx`, `src/pages/GreenDepartmentPage.tsx`, `src/lib/watermarkPhoto.ts`, `src/hooks/useStorage.ts` | Client fallback inserts without `photo_urls` if DB lacks the array column. |
| **Live Tracking, Verification & Reopen** | **Completed** (schema-dependent columns optional) | `?ticket=` auto-search, timeline, OSM map, stamped resolve, 14-day citizen reopen | `src/pages/TrackComplaint.tsx`, `src/components/common/ComplaintStatusTimeline.tsx`, `src/components/common/LiveTicketTracker.tsx` | `closed_at`, `reopen_eligible_until`, `sla_paused`, and `rework_count` need a companion SQL migration for DB persistence across reloads. |
| **Municipal Hierarchy & Dispatch** | **Completed** | Strict Tiers `-1..6`, dept & ward isolation, bulk cascading allotment, CSV export | `src/lib/hierarchy.ts`, `src/lib/csvExport.ts`, `src/pages/DeptDashboard.tsx`, `src/pages/admin/MunicipalAdministratorDashboard.tsx` | Formula-injection escaping (`'=`, `'+`, `'-`, `'@`) and Tier 6 phone masking tested in Vitest. |
| **Control Room & Appeals Verification** | **Completed** | H01–H05 desk, citizen `/callback` appeal link to Verifier, conflict check | `src/pages/ControlRoomDashboard.tsx`, `src/pages/CitizenCallbackPage.tsx`, `src/pages/VerifierDashboard.tsx`, `supabase/migrations/20261201_fix_appeals_and_departments_rls.sql` | `submit_citizen_appeal_to_verifier` RPC + fallback direct insert guarantees appeal delivery. |
| **Ward Polygon Mapping & Staff Geofence** | **Completed** (native service active when toggled) | Interactive 33-ward polygons, Radar scanner, Ward Create/Edit, GPS breach alerts | `src/data/betulWardBoundaries.ts`, `src/components/maps/InteractiveWardComplaintMap.tsx`, `src/components/departments/WardManager.tsx`, `src/services/staffTrackingService.ts` | 30 wards have mapped polygons; wards 18, 21, 23 use radius circles pending survey. |
| **Community Local News & Pre-Moderation** | **Completed** | Citizen/staff publishing with mandatory admin review, social metrics | `src/pages/LocalNewsPage.tsx`, `src/components/admin/AdminNewsModeration.tsx`, `src/components/LocalNewsSection.tsx` | All submissions insert with `status: 'pending'`; moderation supports Approve, Reject with reason, Revoke, and Delete. |
| **Push Notifications & Live Alerts** | **Completed** | Web VAPID + Capacitor native FCM + Realtime in-app toasts + Admin push composer | `src/hooks/useFCM.ts`, `src/components/FCMRegistrar.tsx`, `src/services/notificationBridge.ts`, `supabase/functions/send-push/index.ts`, `public/firebase-messaging-sw.js` | Requires `FIREBASE_SERVICE_ACCOUNT` (or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`) configured in Supabase secrets for live delivery. |
| **Multi-Tenant Platform Owner & Job Queue** | **Partially Completed** | Tenant management, live telemetry, failed job retry runner | `src/pages/admin/PlatformOwnerDashboard.tsx` | Tenant CRUD, suspend toggle, and live DB telemetry are wired; `system_jobs` lacks an automated server worker to execute retried rows. |
| **Bilingual Localization (`EN / हिंदी`)** | **Partially Completed** | Instant UI toggle across citizen & admin consoles | `src/lib/i18n.ts`, `AuthContext.tsx`, `Home.tsx`, `ComplaintForm.tsx`, `TrackComplaint.tsx`, `AdminDashboard.tsx`, `MunicipalAdministratorDashboard.tsx`, `ControlRoomDashboard.tsx`, `VerifierDashboard.tsx` | Citizen pages & primary executive headers toggle cleanly; deep Admin sub-tables (`StaffApprovals`, `AdminUserDirectory`) and `PlatformOwnerDashboard` remain English-only. |
| **Automated SLA Breach Escalation Cron** | **Not Implemented** | Auto-escalate overdue complaints & recompute paused SLA schedules server-side | — | Client highlights overdue complaints (`useMunicipalMetrics.ts`) and pauses/resumes timestamps (`ComplaintDetailModal.tsx`), but no `pg_cron` or scheduled Edge Function runs SLA escalation automatically. |

---

## 6. Design-Time & Runtime Media / Responsive Requirements

### 6.1 Typography & Design Tokens
- **Font Stack (`index.html`, `src/index.css`):** Google Fonts imports `Plus Jakarta Sans` (weights 400–800), `Inter` (400–900), `Noto Sans Devanagari` (400–800 for crisp Hindi rendering), and `Material Symbols Rounded` / `Material Symbols Outlined` alongside crisp vector icons from `lucide-react`.
- **Palette System:** Warm sand background `#faf9f6` / `#f3f1ec` paired with civic blue accent tokens (`--primary-500: #146C94`, `--primary-800: #0E526F`, `--accent: #19A7CE`) cleanly isolating pending status (`#C62828` on `#FEE2E2`) from primary actions.

### 6.2 Language & Localization Support
- **`AuthContext.tsx` & `src/lib/i18n.ts`:** Persists `'en' | 'hi'` preference in `user_profiles.language` and reactive React state, backed by 57 shared dictionary keys in `i18n.ts` plus inline contextual Hindi/English rendering on `Home.tsx`, `CivicHeader.tsx`, `ComplaintForm.tsx`, `GreenDepartmentPage.tsx`, `TrackComplaint.tsx`, `DeptDashboard.tsx`, `WardManager.tsx`, `AdminDashboard.tsx`, `MunicipalAdministratorDashboard.tsx`, `ControlRoomDashboard.tsx`, and `VerifierDashboard.tsx`.

### 6.3 Media Capture, Watermarking & Asset Weight
- **User-Captured Evidence (`watermarkPhoto.ts` & `useStorage.ts`):** Photos are scaled down client-side to `MAX_DIMENSION = 1200` px and compressed at `JPEG_QUALITY = 0.80` with a hard `MAX_OUTPUT_BYTES = 2.5 MB` cap before canvas-stamping GPS coordinates, Open Location Code, address snippet, timestamp, and an optional static OSM map preview (`MAP_FETCH_TIMEOUT = 3500 ms`). Multi-photo upload sends up to 3 images sequentially via XMLHttpRequest byte progress tracking (`tryXhrUpload`) with Supabase Storage JS client fallback.
- **Static Public Assets (`public/` Inventory = 34 files, 25.99 MB total):** While app icons (`public/icons/betul-nagar-192.png` at 17.2 KB, `betul-nagar-512.png` at 79.6 KB), hero JPEGs (~60–84 KB each), and webp/avif vectors (`5.9–7.5 KB`) are lightweight, several department illustrations (`green.png` 2753 KB, `greeen pannel.png` 2753 KB duplicate, `rain_water.png` 2516.1 KB, `cleaning.png` 2443.4 KB, `sewage.png` 2406.7 KB, `65b71aa0...png` 2345.8 KB, `road.png` 2104.7 KB, `water.png` 1999.9 KB, `street_light.png` 1842.8 KB, `C&D.png` 1783.3 KB) and `public/hero/pexels-gizem-gokce-1072613075-36110365.jpg` (2264 KB) dominate initial static payload weight.

### 6.4 Multi-Device Responsiveness & PWA / Native Adaptation
- **CSS Breakpoints (`src/index.css`):** Explicit responsive media rules handle small phones (`<= 380px`), phones (`<= 640px`), tablet split (`<= 767px` / `>= 768px`), compact laptops (`<= 1023px`), desktop sidebars (`>= 1024px`), plus `@media (prefers-reduced-motion: reduce)`.
- **Navigation Adaptation:** Mobile viewports switch from sidebar drawers to pinned bottom action docks across citizen pages (`BottomNav.tsx`), `AdminDashboard`, `MunicipalAdministratorDashboard`, and `DeptDashboard`, with `viewport` `maximum-scale=5.0` accessibility scaling preserved.

---

## 7. Security & Data Protection Layer

| Security Requirement | Status | Implementation Observed | Notes & Verified Gaps |
| :--- | :--- | :--- | :--- |
| **Authentication & Session Management** | **Completed** | Supabase GoTrue email/password & JWT sessions (`AuthContext.tsx`), automatic session refresh & auth listener, `AuthChecker.tsx`, `RoleGuard.tsx`, `/forgot-password` & `/reset-password`. | `/admin` enforces `isPlatformAdminProfile`; `Staff ID` lookup resolves email before password challenge in `DeptLogin.tsx`. |
| **Password Hashing & Policy** | **Completed** (server-side) | Handled natively inside Supabase Auth (bcrypt). Client checks `password === confirmPassword` (`RegisterForm.tsx`, `ResetPasswordPage.tsx`). | No explicit client-side password complexity meter beyond Supabase server defaults. |
| **Role-Based Access Control (Frontend & DB)** | **Completed** (across migration SQL) | Frontend `RoleGuard.tsx` wraps `/municipal/dashboard`, `/control-room`, `/verifier`, `/platform/dashboard`; `DeptDashboard` & `AdminDashboard` enforce session checks; PostgreSQL migrations apply 27 `ENABLE ROW LEVEL SECURITY` and 77 `CREATE POLICY` rules across core, social, FCM, workflow, ward, and appeal tables. | Base reference `schema.sql` omits RLS policies (`rls=0`, `policies=0`), requiring migrations (`supabase_setup.sql`, `fix_user_profiles_rls.sql`, `20261015_*`, `20261201_*`) to be applied in order. |
| **Edge Function Authorization & Push Secret Isolation** | **Completed** (with broad CORS) | `supabase/functions/send-push/index.ts` checks Bearer token validity (`authClient.auth.getUser()`), checks `user_profiles` privilege tokens, rejects `'rejected'` profiles with HTTP 403, and loads Firebase private key exclusively from Deno secrets (`FIREBASE_SERVICE_ACCOUNT` / `FIREBASE_PRIVATE_KEY`). | `corsHeaders` sets `'Access-Control-Allow-Origin': '*'`; restrict to `https://www.betulnagar.co.in` for stricter production hardening. |
| **Input Sanitization, PII Masking & Export Safety** | **Completed** | `src/lib/inputValidation.ts` sanitizes names, 10-digit Indian mobiles, integers, and coordinates; `maskPhoneNumber` hides citizen numbers for Tier 6 viewers in UI and CSV; `src/lib/csvExport.ts` escapes quotes/newlines and prefixes `'` on formula starters (`=`, `+`, `-`, `@`, `\t`, `\r`). | All CSV/hierarchy/validation edge cases verified by 9 passing Vitest unit tests. |
| **Storage Upload Authorization** | **Partially Completed** | `useStorage.ts` uploads stamped JPEGs to `complaint-photos`. | `tryXhrUpload` sends `supabaseAnonKey` in the `Authorization` header even when a user is signed in (`supabase.storage.upload` fallback uses authenticated session); tighten Storage RLS or pass active session JWT when present. |
| **Transport Security & HTTP Response Headers** | **Partially Completed** | HTTPS enforced by Vercel & Supabase; Android Digital Asset Links served cleanly from `vercel.json` (`/.well-known/assetlinks.json`). | `vercel.json` does not set `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, or `X-Frame-Options`. |
| **Secret Management & Repo Hygiene** | **Partially Completed** (needs cleanup) | Personal hardcoded admin emails removed (`adminConfig.ts` reads `VITE_DESIGNATED_ADMIN_EMAILS`); release keystore passwords moved out of `android/app/build.gradle` into `keystore.properties` / `BETUL_KEYSTORE_*` env vars. | `.env` (containing public `VITE_*` Firebase/Supabase keys) and `android/app/google-services.json` are tracked in Git, and `firebase.ts` / `supabase.ts` still retain fallback public keys. Move `.env` to `.gitignore` cleanly. |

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

| Priority | Gap / Issue | Observed Evidence | Recommended Next Step |
| :---: | :--- | :--- | :--- |
| **P0** | **Git-Tracked `.env` & Fallback Keys** | `git ls-files` tracks `.env` and `android/app/google-services.json`; `firebase.ts` and `supabase.ts` hardcode public fallback credentials. | Remove `.env` from git tracking (`git rm --cached .env`), add `.env` to `.gitignore`, require build env vars in Vercel/CI, and rotate keys if exposed. |
| **P1** | **Unapplied Optional Schema Columns** | Client writes/reads `photo_urls`, `sla_paused`, `sla_paused_at`, `total_pause_duration_minutes`, `rework_count`, `closed_at`, `reopen_eligible_until`, `can_export_data` with client-side fallback catches (`supabase/migrations/` does not yet declare these columns). | Add a formal idempotent migration (`ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS ...; ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS can_export_data boolean DEFAULT false;`) and run on Supabase. |
| **P1** | **Missing Security Headers & Narrow CORS** | `vercel.json` only sets `.well-known` headers; `supabase/functions/send-push/index.ts` uses `Access-Control-Allow-Origin: '*'`. | Add `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, and strict origin allowlisting in `send-push`. |
| **P1** | **Signed Android Keystore Secrets in CI** | `.github/workflows/release-betul-android.yml` builds signed APK only when `BETUL_KEYSTORE_BASE64`, `BETUL_KEYSTORE_PASSWORD`, `BETUL_KEY_ALIAS`, `BETUL_KEY_PASSWORD` secrets exist (otherwise falls back to Debug APK). | Store production release keystore secrets in GitHub Repository Settings -> Actions Secrets and align `assetlinks.json` SHA-256 fingerprint. |
| **P2** | **Unoptimized Public Raster Images (`25.99 MB`) & Tailwind CDN** | `public/` contains ~23 MB of unoptimized 1.8–2.8 MB PNGs (plus duplicate `greeen pannel.png` & 2.2 MB hero JPG); `index.html` loads `https://cdn.tailwindcss.com` at runtime. | Compress/convert `public/*.png` assets to WebP/AVIF (<150 KB each), remove duplicate `greeen pannel.png`, and compile Tailwind at build time via PostCSS/Vite plugin. |
| **P2** | **Storage Upload XHR Auth Header** | `useStorage.ts` `tryXhrUpload` sends `supabaseAnonKey` in `Authorization` header even for authenticated staff/citizens. | Read current `supabase.auth.getSession()` access token in `useStorage.ts` and attach the user JWT cleanly. |
| **P2** | **`system_jobs` Execution Worker & SLA Cron** | `PlatformOwnerDashboard.tsx` retries failed `system_jobs` in DB, and `ComplaintDetailModal` updates SLA pause timestamps, but no server cron processes jobs or escalates breached tickets automatically. | Deploy scheduled Supabase Edge Function / `pg_cron` job for SLA breach escalations and `system_jobs` processing. |
| **P3** | **`SeoHead.tsx` Route Titles & Unused Artifacts** | `SeoHead.tsx` omits `/control-room`, `/verifier`, `/platform/dashboard` (`Page Not Found` title flash); `StaffApprovalTable.tsx`, `schema.sql` (no RLS), and unused `package.json` deps (`firebase-admin`, `webflow`) remain on disk. | Add `noindex` titles for those 3 staff routes in `SeoHead.tsx`, remove unused `StaffApprovalTable.tsx` & server packages from `package.json`, and translate deeper Admin/Owner tables into Hindi. |
