# VCON Business Hub — Review and Remediation Plan

## Repository assessment (2026-12-11; updated after Supabase selection)

The current repository is a static HTML/CSS/JavaScript portfolio and individual digital-card demo. It has no package manifest, server/API, authentication, authorization, database schema, migrations, deployment configuration, or automated test framework. `supabase/migrations/` exists but contains no migration files. The editor itself describes data as browser-local and unauthenticated. Therefore this checkout cannot safely implement or verify a multi-tenant Business Hub without first selecting/provisioning a backend and identity architecture.

## Preserved functionality

- Existing portfolio pages and public digital card remain in place.
- Card editor normalizes input and stores profile changes in browser `localStorage`; it is not shared publishing.
- Public card reads the same browser-local profile on that browser; preview uses same-origin `postMessage`.

## Architecture and assumptions

- Do not treat this static site as a secure SaaS backend.
- Do not add demo tenant data or credentials to production-facing pages.
- Business Hub routes/modules, server-side tenant enforcement, analytics, leads, physical assets, billing, authentication, and audit logs are not present in the inspected source.
- A backend provider, identity model, hosting/deployment target, data retention requirements, and operational ownership must be decided before Phase 1 implementation.

## Remediation sequence

1. Choose backend/database and authentication provider; define organization membership and role model.
2. Design additive schema/migrations, tenant-scoped access policies, audit events, and data lifecycle; review security model before deployment.
3. Implement authenticated organization shell and server-enforced tenant context.
4. Add employee/card CRUD with validation and preservation of current public URLs.
5. Add branding and employee self-service with explicit field permissions.
6. Add real event tracking and analytics only after event definitions, consent, retention, and privacy requirements are settled.
7. Add tests/integration environment and verify existing card/portfolio regressions before release.

## Verification constraints

No relevant automated tests or build scripts are configured in this repository. Supabase is the selected backend target and an additive tenant foundation migration now exists at `supabase/migrations/202612110001_business_hub_foundation.sql`. It has not been applied to a Supabase project or runtime-tested. Manual SQL review is not equivalent to runtime/security verification.

## Immediate next steps

1. Provision a separate Supabase development project and configure its URL and publishable key outside source control. Never expose the service-role key in browser code.
2. Apply the migration to development and test organization bootstrap, membership roles, cross-tenant reads/writes, and tenant-consistent department/branch references.
3. Add Supabase client/auth UI and protected Business Hub shell only after the RLS checks pass.
4. Add employee and card management flows, then regression-test the existing static portfolio/card.
