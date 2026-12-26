# VCON Business Hub — Progress Tracker

Last reviewed: 2026-12-24 (OCR preprocessing, confidence, QR, and live browser validation updated)

## Status summary

| Area | Status | Evidence / limitation |
|---|---|---|
| Existing portfolio website | Present, not runtime-verified | Static HTML pages and shared assets/scripts; no test harness available. |
| Individual digital card display | Partially functional | `assets/js/profile.js` renders profile from localStorage/defaults; no hosted per-user storage. |
| Card editor | Partially functional | `edit-profile.html` and `assets/js/profile-editor.js` provide browser-local editing; no sign-in or shared publishing. |
| Business Hub dashboard / KPIs | Partially implemented with live operational metrics | Overview now calculates tenant-scoped workforce, active-card coverage, card status, published profiles, and next actions. Visits/leads/ROI remain unavailable until real tracking exists. |
| Employees, orgs, departments, branches | Partially implemented | Organization-scoped list and owner/admin create/edit flows use the existing RLS-protected table; filtering, pagination, departments, branches, and invites remain pending. |
| Auth, roles, tenant isolation | Partially implemented | New Business Hub entry uses Supabase email/password auth and RLS-backed membership reads; owner bootstrap invokes database RPC. Cross-tenant behavior still requires two-user runtime verification. |
| Business Hub shell | Partially implemented | `business.html` provides responsive authenticated workspace and organization selector; Employees module now has list/create flows. |
| Digital card management | Partially implemented; profile RPC repair reported applied | Allocation/status and public profile editor exist. Hub card View opens `Essential.html` and uses the shared card renderer with public Supabase fields; runtime visibility checks remain pending. |
| Card contact capture / phonebook | Phase 1 migration reported applied; runtime checks pending | CRUD form, details, soft delete, optional photo, professional/contact fields, and tenant RLS migration added. |
| Phonebook business-card OCR | Enhanced local OCR implemented; partially verified | Upload OCR, contrast/threshold candidates, confidence-based candidate selection, low-confidence rotation retries, actual word confidence/bboxes, editable suggestions, QR URL/vCard decoding, and no-save review are implemented. Perspective correction and camera/device coverage remain outstanding. |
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
- Added tenant-filtered employee listing and owner/admin-only creation UI with HTML validation, pending-submit handling, duplicate-ID feedback from Postgres, and mobile table scrolling.
- Added owner/admin employee edit flow; update requests filter by both employee ID and selected organization ID.
- Added `supabase/migrations/202612220001_digital_cards.sql` and a Cards module for organization-scoped allocations, active/inactive status, and owner/admin management. Card records are not connected to public profile rendering.
- User reports successful application of the digital-card migration; runtime table/policy behavior remains unverified.
- Added public-safe profile fields, owner/admin editor with explicit publish toggle and compressed optional profile image. Anonymous lookup uses an RPC that returns only published profiles linked to active cards; employee/private records are not exposed. Profile RPC repair reported applied.
- Routed Business Hub published-card View links to `Essential.html?card=<slug>` and loaded the approved Supabase profile into the existing `DigitalCardProfile` renderer; standalone public-card page remains as a legacy fallback.
- Replaced the generic overview with tenant-scoped live operational KPIs, card coverage calculation, readiness actions linking to the relevant modules, and an explicit analytics-not-connected state. No synthetic figures are displayed.
- Added an Essential-template contact popup for published Hub cards, explicit consent and lead/client/opportunity classification, honeypot submission, a server-side validation RPC, and a RLS-protected phonebook. Org owners/admins can read the organization phonebook; authenticated cardholders matching active employee company email can read contacts for their active cards.
- Contact capture requires `202612220004_card_contacts.sql`; anonymous submission still needs production CAPTCHA/rate limiting controls.
- User reports successful application of `202612220004_card_contacts.sql`; runtime behavior remains unverified.
- Added optional company-name capture and phonebook display with an additive RPC/schema migration `202612220005_contact_company_name.sql`; not yet applied.
- Added Phase 1 Phonebook CRUD migration and UI in `202612230001_phonebook_crud.sql`, including backward-compatible fields, owner/admin/cardholder policies, manual creation, detail view, edit, soft delete, and optional compressed photo.
- User reports `202612230001_phonebook_crud.sql` succeeded; CRUD and authorization behavior still need browser verification.
- Added an incremental Phonebook scanner entry point with image upload/camera capture, front/back preview, resolution/type/size validation, browser-local English OCR, progress/cancel, and raw-text review/copy. Tesseract.js and its language data are lazily loaded from jsDelivr; image pixels are not uploaded by this UI. Field mapping, duplicate detection, and saving scanned contacts are intentionally not included in this OCR capture phase.
- Camera capture has not been runtime-verified and requires browser permission plus a secure context (HTTPS or localhost). Browser OCR upload/extraction was verified locally; first use requires CDN access to load the OCR engine and language data.
- Connected extracted OCR text to conservative, editable suggestions for name, title, company, email, phone, website, and LinkedIn; all fields remain user-editable and must be confirmed in the existing Phonebook form. Added an organization-scoped duplicate check by email, normalized phone, and name+company; user can view, explicitly update, create separately, or cancel. Updating an existing match is an explicit choice, never an automatic merge.
- Duplicate matching depends on current rows returned by the authenticated organization-scoped `card_contacts` query and remains subject to existing RLS. Runtime validation of OCR parsing, persistence, and tenant isolation is pending.
- User reported PostgreSQL error 42P13 while applying profile migration because the lookup RPC already exists with an older OUT row shape. Added an idempotent column/RPC repair migration; not yet applied.
- User reports `202612220003_public_card_picture_rpc_repair.sql` succeeded; runtime profile/image/public visibility checks remain pending.

## Remaining blockers

Test create/view/edit/soft-delete and verify admins/cardholders/other tenants are appropriately isolated. Add CAPTCHA/server-side rate limiting before production exposure. Search/filter/categories/tags/favorites/sorting and later phases remain pending. Existing static portfolio/card pages are unchanged.
- Browser validation with the authenticated local Hub confirmed Phonebook loads three organization contacts, the manual/scan choice and scanner dialogs open, and local upload OCR extracts text from a sample poster without saving it. Synthetic extracted text correctly prefills editable contact fields after fixing website parsing that previously matched the email domain. A duplicate email correctly opened the duplicate-choice dialog; Cancel left the original three contacts unchanged. Camera capture and the explicit update/create-separate duplicate branches remain unverified.
- User-provided `Media (3).jpg` upload completed OCR, but the image contains multiple overlapping angled cards and produced mostly garbled text; field suggestions were inaccurate. The editor was cancelled without saving. Recommend a single card, flat, close, and well-lit for meaningful OCR results; OCR confidence/quality warnings and image cropping are not yet implemented.
- Retested with the user's close-up single-card image: OCR recovered the contact name, sales-manager role, and one phone number, while the company text remained noisy and email was not recovered. Updated role extraction to split the role from the name and narrowed domain detection to avoid treating the company suffix `CO.LTD` as a website. The revised prefill gave `Lelow Bao`, `Sales Manager`, and the phone; editor was cancelled with no save.
- Retested with `Media (4).jpg`: OCR recovered the email and mobile number; text/field prefill recovered `Ar-Jay De La Fuente` and `Solutions Advisor` after role/name matching was refined. Company name was not confidently recognized, so it remained blank for manual correction. Form was cancelled without saving.
- Expanded OCR with a provider adapter (Tesseract.js remains the current provider), original/grayscale-percentile-enhanced/Otsu-threshold candidates, Tesseract page segmentation modes, and 90/180/270 rotation retries when word confidence is low or the source is portrait. Candidate selection uses Tesseract's returned word confidence; word order and bounding boxes remain in memory for field evidence. No confidence is persisted.
- Added advisory low-resolution (existing input check), blur, darkness, and glare indicators, with explicit heuristic wording. Original scan remains visible in contact review and is discarded when the scanner/form is closed; it is not uploaded or saved to the database.
- Added local QR decoding through on-demand jsQR CDN code. Decoded URLs display as links but are not opened automatically. vCard payloads map only supported values to the existing schema; extra values are held in notes because current contact columns are singular.
- On the close-up `Media (4).jpg`, enhanced candidate recognition returned a measured mean word confidence of 89% (not an accuracy score), recovered name/title/email/mobile and QR URL, and review mapped the name/title/email. A later field-confidence result marked the phone at 49%, so it is visually flagged for checking. Philippine context from the recognized address normalized the local mobile to `+639083054451`. Company OCR was not reliable and stays blank. No contact was saved.
- Root cause: the prior pipeline passed the unmodified image once to English Tesseract.js and kept only its flat text, discarding Tesseract word confidence and boxes. Field extraction then used broad line/regex matches, so title/company tokens and email domains could be misclassified; angled, overlapping, small-text cards further reduced recognition quality.
- Remaining OCR limits: no robust automatic card-edge/perspective correction, no multilingual model selector, no reliable company extraction from the supplied card, and no confidence-backed field mapping where recognized words do not match. The browser's native `BarcodeDetector` was unavailable, so the implementation uses the optional local jsQR script fallback. Tesseract.js and jsQR scripts/language data load from CDNs on demand; card images/contact values are processed in-browser. External OCR APIs and paid services were not added.
- Validation: authenticated local browser run successfully uploaded and OCR-processed the close-up card, decoded its QR URL, displayed original image and actual confidence hints, and kept the contact review unsubmitted. Duplicate-cancel test left the three records unchanged. Static IDs, browser JavaScript parse check, and `git diff --check` passed. Camera capture, vCard QR payloads, and other browsers/devices remain untested; no automated test harness exists.
