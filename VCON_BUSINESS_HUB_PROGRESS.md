# VCON Business Hub — Progress Tracker

Last reviewed: 2026-12-11 (both policy migrations reported applied to Supabase)

## Status summary

| Area | Status | Evidence / limitation |
|---|---|---|
| Existing portfolio website | Present, not runtime-verified | Static HTML pages and shared assets/scripts; no test harness available. |
| Individual digital card display | Partially functional | `assets/js/profile.js` renders profile from localStorage/defaults; no hosted per-user storage. |
| Card editor | Partially functional | `edit-profile.html` and `assets/js/profile-editor.js` provide browser-local editing; no sign-in or shared publishing. |
| Business Hub dashboard / KPIs | Not implemented | No `/business` route, dashboard, API, or analytics persistence found. |
| Employees, orgs, departments, branches | Schema foundation implemented; UI/API not implemented | Migration reported successful in Supabase SQL Editor; existence verification still pending. |
| Auth, roles, tenant isolation | Partially implemented | New Business Hub entry uses Supabase email/password auth and RLS-backed membership reads; owner bootstrap invokes database RPC. Cross-tenant behavior still requires two-user runtime verification. |
| Business Hub shell | Partially implemented | `business.html` provides responsive authenticated workspace shell and organization selector; no employee/card management UI yet. |
| Digital card organization management | Not implemented | Existing individual editor is not organization administration. |
| Physical NFC assets, leads, campaigns, approvals, billing | Not implemented | No corresponding application modules or APIs found. |
| Automated tests | Blocked by repository setup | No package manifest/test runner; live RLS policies remain unverified. |

## Review findings (severity)

- **High — No server-side authentication or tenant isolation.** Business Hub data/API operations cannot be safely delivered by this static-only codebase. No such data/API was found to expose in this revision.
- **High — Editor is browser-local, not a publishing system.** `localStorage` is device/browser-specific and offers no account access control, persistence service, or cross-user synchronization. UI copy discloses this limitation.
- **Medium — No analytics source of truth.** Dashboard KPIs/charts are absent; no event model or tracking API exists. Do not infer business outcomes from page UI.
- **Medium — No automated regression/security coverage.** There is no configured harness, so acceptance criteria are unverified.
- **Low — Runtime/mobile behavior not verified.** Responsive styles exist, but no browser/device execution was available as part of this source-only review.

## Remediation performed

- Added the additive Supabase foundation migration for organizations, memberships, departments, branches, employees, tenant-scoped RLS, and atomic authenticated organization creation.
- Updated the plan with the selected Supabase target and immediate setup/verification sequence.
- Existing portfolio/card application code remains unchanged.
- Policy review found admins could alter owner memberships under the original broad membership policy. Added `supabase/migrations/202612110002_owner_only_membership_admin.sql` to restrict membership administration to owners; user reports successful application.
- Added `business.html`, `assets/js/business.js`, and `assets/css/business.css` for Supabase email/password sign-in/sign-up, session handling, owner-bootstrap RPC, organization selector, and responsive shell. Only the publishable key is used client-side; no service-role key is present.

## Remaining blockers

Exercise RLS with two test users in separate organizations. Configure Supabase Auth email-confirmation/redirect settings for the deployed site. Employee/card CRUD UI, hosting, and automated test harness remain pending. Existing static portfolio/card pages are unchanged.
