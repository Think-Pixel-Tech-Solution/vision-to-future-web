# Backend

The backend provides enquiry email, single-admin authentication, pricing, homepage statistics, and Team Management APIs.

The R2 connection helper uses `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME`, `CLOUDFLARE_R2_ENDPOINT`, and `CLOUDFLARE_R2_PUBLIC_URL`. These are backend-only settings.

## Admin authentication

The admin signs in with `ADMIN_USERNAME` and a scrypt `ADMIN_PASSWORD_HASH`. Sessions use random tokens in an HttpOnly, SameSite=Strict cookie; only SHA-256 token hashes are stored in the existing `public.admin_sessions` table. The backend accesses that table using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Never expose the service-role key to the browser. The table must already exist with RLS enabled and no `anon` or `authenticated` access.

1. Run `node backend/utils/generate-admin-password-hash.js` in an interactive terminal. Enter and confirm a password of at least 12 UTF-8 bytes.
2. Add the printed `ADMIN_PASSWORD_HASH` and your chosen `ADMIN_USERNAME` to `backend/.env`. Keep this file private. Set `SESSION_DURATION_HOURS` if the default of 24 hours is not suitable.
3. Configure `ALLOWED_ORIGIN` to the exact frontend origin (for example `http://localhost:5500`), or a comma-separated list of exact origins. Start the backend and frontend as described below, and open `http://localhost:5500/admin/`.

The following routes are available:

- `POST /api/auth/login` takes JSON `username` and `password`, creates a session, and sets the cookie.
- `GET /api/auth/me` returns the authenticated username or HTTP 401.
- `POST /api/auth/logout` revokes the cookie's session and clears the cookie, even for expired sessions.

State-changing requests require the exact `Origin` and an `X-VTF-CSRF: 1` header; cross-origin requests must use credentials. Cookies are marked `Secure` when `NODE_ENV=production`. SameSite=Strict requires the frontend and API to be same-site; cross-site hosting needs a separate cookie and CSRF design. Configure `window.VTF_API_BASE_URL` before loading `auth-client.js` if the API is on a different origin.

`ALLOWED_ORIGIN` takes precedence over `FRONTEND_URL`. Its comma-separated entries are trimmed, empty entries ignored, and origins compared exactly; do not include paths or trailing slashes. If `ALLOWED_ORIGIN` is absent or empty, `FRONTEND_URL` remains a single exact-origin fallback. Use separate environment-specific values rather than adding development origins to production.

The standalone `/admin/login.html` page uses the existing authentication routes and dashboard gate. **Remember my username** saves only the username on that device after successful sign-in; it never stores a password or changes the server-configured session duration. Unchecking it removes the saved username. Password recovery is not configured, so no recovery link is displayed. The login visuals reuse the existing logo and architectural image, require no external fonts or animation libraries, and respect reduced-motion preferences. Run `node --test backend/tests/login-browser.test.js` for isolated browser coverage of valid/invalid login, network/service failures, duplicate submits, cookie persistence, logout/expired sessions, accessibility and responsive widths; this test does not write to Supabase or R2.

`middleware/admin-auth.js` exports `authenticateAdmin(req)` for protected APIs. Each such route must validate its origin and CSRF header before calling it, reject a null result with HTTP 401, and handle session-store errors as service failures.

**Production login:** apply `backend/sql/admin-login-rate-limit.sql` in Supabase before deploying. Production uses a shared limit of 10 attempts per client per 15 minutes and fails closed if the rate-limit service or trusted Vercel IP is unavailable. Local development retains a process-local limiter. A frontend-to-backend proxy may cause visitors to share one IP bucket; verify this on the deployed infrastructure. The static dashboard HTML and browser-local `localStorage`/IndexedDB data are not server-protected; the login gate is a user-interface control, not a way to make those files or local data confidential. Restrict static admin assets at the hosting layer if confidentiality is required. Other existing browser-local content and enquiries have not been migrated to Supabase.

To run the integration test against the configured Supabase project:

```powershell
node --env-file=backend/.env --test backend/tests/auth.integration.test.js
```

The test inserts sessions using a randomly generated test username and deletes only those test rows afterward. It does not modify the table schema.

## Dashboard Overview

The overview reads the existing authenticated project, blog and team snapshots in parallel; it displays saved database records, not unsaved management drafts or browser-local activity. Refresh retries unavailable sources, and saved-content notifications trigger a debounced refresh. No new tables, environment settings or chart dependencies are required.

The five counters show all projects, delivered projects, ongoing projects, published blogs and all team members. Completed lifecycle projects are delivered; planning, in-progress and on-hold projects are ongoing. Unrecognized statuses are explicitly labeled in the distribution chart. Growth supports the last 6, 12 or 24 calendar months. Creation counts use recorded creation dates; completion counts appear only when delivered projects have recorded completion dates. Missing dates are disclosed and never estimated. Recent projects are the latest five by creation date.

Recent updates are derived from actual record timestamps, not a complete audit trail. The team snapshot exposes update timestamps but not creation timestamps, so the overview does not invent team-added events. Shortcuts reuse the existing management navigation and preserve editor contents. Enquiries, media statistics/library and services are excluded from this overview. **Retry R2 Cleanup** runs the existing reference-safe cleanup endpoint and displays its results or errors; it does not delete files still referenced by saved content. Cleanup also runs automatically when the dashboard loads.

Run `node --test backend/tests/admin-overview.test.js backend/tests/admin-overview-browser.test.js` for isolated aggregation and browser coverage of source failures/recovery, empty and missing-date states, chart interaction, shortcuts, responsive layouts and dark mode. These tests use fixture API responses and do not write to Supabase or R2.

## Pricing packages

Pricing Management specifications can be reordered by dragging the handle, including with touch, or using the accessible Move Up/Down buttons. Reordering changes only the current draft; **Save Changes** publishes the displayed order through the existing pricing API. No schema changes are required.

`GET /api/pricing-packages` is public. `POST /api/pricing-packages`, `PUT /api/pricing-packages/:id`, and `DELETE /api/pricing-packages/:id` require the admin session, exact `Origin`, and `X-VTF-CSRF: 1`. They use the existing `pricing_packages` table through the backend service-role client. IDs are restricted to `basic`, `modern`, and `premium`; prices are non-negative whole numbers, with zero displayed as "Contact us for pricing". The public page refreshes its pricing data when opened or revisited.

Existing browser-local pricing is not automatically migrated or deleted. Re-enter it through Pricing Management after signing in. The shared `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ALLOWED_ORIGIN` settings are required; no additional environment variables or schema changes are needed.

Run `node --env-file=backend/.env --test backend/tests/pricing.integration.test.js` to test against the configured database. The test uses an unused package slot and a temporary session and cleans up its own records. It skips the write scenarios if all three slots are occupied.

## Homepage statistics

`GET /api/homepage-stats` returns the public counters in position order. `PUT /api/homepage-stats` saves all four counters in one database request, and `DELETE /api/homepage-stats` clears them. Both write operations require the existing admin session, exact origin, and CSRF header. Website Content manages these values; the homepage and About page load them from the API.

No schema or environment changes are needed. Existing browser-local values are not automatically migrated or deleted; enter all four counters in Website Content and save them to publish. Clearing statistics removes the shared database values for all visitors.

## Team Management and R2

Before using Team Management, review and run `backend/sql/team-management.sql` in the Supabase SQL Editor. It uses the existing `team_members` and `media_assets` tables, adds `team_upload_operations` for upload recovery records, and installs service-role-only functions. It does not migrate browser-local team data; re-enter it through Team Management after applying the SQL. No existing R2 objects are removed.

`GET /api/team` returns active public profiles; `GET /api/team?admin=1` requires an admin session and returns the complete editing snapshot. `PUT /api/team` requires the existing session, exact origin, and CSRF header. It validates the complete draft and commits it atomically; a stale snapshot returns HTTP 409 instead of overwriting newer edits. `POST /api/team-image` requires the same authorization and accepts raw JPEG, PNG, or WebP content with a `Content-Length`. The backend verifies the image signature, uploads to a unique R2 key, and records metadata in `media_assets`. Authenticated `GET /api/team-image?id=...` retrieves a team image for cropping. The browser retains the draft when an upload or save fails.

Configure the R2 public URL to serve bucket objects. Previously saved legacy external images may require CORS on their original host for cropping. Team and project image uploads are limited to 4 MiB after optimization, below Vercel's 4.5 MB request limit. Larger images must be reduced before upload.

An upload may succeed in R2 but fail before its metadata or team save commits. `team_upload_operations` records pending, uploaded, failed, and complete operations for manual review; an unreferenced `media_assets` row can also remain after a failed or abandoned draft. These unfinished uploads are **not** automatically deleted. See the cleanup section for files detached from saved team profiles.

Restart the local API and frontend after applying the migration. Open the dashboard, add a member and optional image, select **Add Team Member**, then **Save Team Changes**. Refresh the About page to confirm the published profile. A failed save keeps the draft; on a 409 conflict copy any unsaved edits before reloading. The existing sign-in and Supabase settings are required, along with the Cloudflare variables listed above.

Run `node --test backend/tests/team-api.test.js backend/tests/r2-client.test.js` for isolated API tests. `backend/tests/team-database-fixture.sql` and `backend/tests/team-database.test.sql` are intended only for a disposable PostgreSQL database, not the live project.

## Project Management and R2

For project API 503 errors, match the reference ID in the response/admin error to the backend's `[projects] Request failed.` log. It records the failing stage (such as `authenticate`, `database-client`, or `project-save`) and sanitized database/network error codes, without project content, raw database messages, credentials, or request bodies. Deploy/restart the backend to enable these diagnostics, retry once, and inspect the matching log before changing database functions or retrying repeatedly.

Individual project page publication uses `backend/sql/project-publication.sql`, applied after the existing project migration. All existing projects start without a publication record; existing public listing behavior is unchanged. The separate **Project Publishing** dashboard section lets an authenticated admin set a unique slug and optional title and description, and explicitly publish or unpublish each page. Publication records are handled through the existing projects endpoint using `GET /api/projects?publication=1&public=1` for public reads and authenticated `GET/PUT /api/projects?publication=1` for admin management. Project deletion cascades to its publication record.

Test the migration and workflow on a disposable Supabase project first. Apply the migration before deploying the backend and deploy the backend before the frontend, because the sitemap depends on this endpoint. No new environment variables or R2 changes are required.

Review and run `backend/sql/project-management.sql` in the Supabase SQL Editor **after** `team-management.sql` and `media-cleanup.sql`. It adds service-role-only snapshot and atomic save functions, plus cleanup triggers, without deleting existing projects or images. The shared `team_upload_operations` table also tracks project uploads despite its name. No environment variables or new tables are required.

For databases already using Project Management, back up and review `backend/sql/project-media-replacement.sql`, then apply it in the Supabase SQL Editor. Do not rerun the original Project Management migration. The upgrade replaces only `project_save`: obsolete cover/gallery references are removed before inserting replacements, after validation within the same transaction. This avoids temporary single-cover uniqueness conflicts when cropping/replacing images while preserving concurrency checks, project IDs, untouched details/updates/final images, and reference-safe cleanup. It does not remove R2 files or modify existing records when applied.

The dashboard loads a versioned project snapshot. Add, edit, or remove entries in the draft, then select **Save Project Changes** to publish them together. Cover and gallery images are uploaded to R2 under `projects/`; existing project details and updates outside this editor are preserved. A stale snapshot produces a conflict instead of overwriting another editor. Copy unsaved edits before reloading after a conflict. Removing a saved image or project queues eligible project-owned objects for the existing reference-safe cleanup, subject to its legacy URL pause and other protections described below. An uploaded image from an abandoned or failed draft is not automatically deleted.

Existing browser-local projects are neither imported nor deleted. Re-enter them through Project Management if needed; save a copy before clearing browser storage. The former public-page browser-local editor now directs administrators to the dashboard. Restart the backend after applying the SQL, sign in, add a project with an optional cover and gallery, choose **Add Project**, then **Save Project Changes**. Refresh the homepage and Projects page to check the published result. To test failures, disconnect the backend or R2 and verify that the draft remains available for retry; restore the service before saving again.

`GET /api/projects` exposes public display fields only. Authenticated `GET /api/projects?admin=1` and `PUT /api/projects` provide the editing snapshot and atomic save. Authenticated `POST /api/project-image` and `GET /api/project-image?id=...` reuse the existing R2 image handling and CSRF protections. Run `node --test backend/tests/project-api.test.js backend/tests/team-api.test.js backend/tests/media-cleanup.test.js` for isolated API tests. The project SQL fixtures and test are intended only for a disposable PostgreSQL database.

## Blog Management and categories

Review and run `backend/sql/blog-categories.sql`, then `backend/sql/blog-management.sql` in the Supabase SQL Editor. Run them only once and only after the Team Management and media-cleanup migrations. They use the existing blog and media tables; they do not delete existing data or change environment variables. Existing browser-local posts, categories and IndexedDB media are not automatically imported or deleted. Re-enter them through the dashboard if required.

Blog categories and individual articles are saved immediately; **Save as Draft** keeps articles private from the public API, and **Publish Blog** makes them visible on the homepage, blog listing and details pages. Changes use a snapshot version to prevent overwriting concurrent edits. On a conflict, copy unsaved form content before refreshing. Deleting a category leaves its articles uncategorized. Saved HTML is sanitized. The admin editor's media picker uses R2; images and videos are uploaded directly from the browser using short-lived signed URLs and a temporary staging key. The server verifies the uploaded size and signature and copies the object to a permanent key before registering it. The maximum single upload is 5 GiB; the signed URL expires after one hour. Public R2 objects, including files uploaded for drafts, are accessible to anyone who knows their URL.

For databases already using Blog Management, review and run `backend/sql/blog-media-replacement.sql` once in the Supabase SQL Editor, then restart/deploy the backend. It replaces only the save function: removed media references are deleted before replacement references are inserted, within the same transaction, after all input validation. This avoids transient uniqueness conflicts when cropping/replacing a cover and preserves existing cleanup triggers, conflict protection and saved blog IDs/slugs. Do not rerun the original Blog Management migration on an existing database.

Blog covers accept images only (JPG, PNG or WebP). Images retain the existing animated gallery; videos appear in a separate wrapping row with native controls, their original aspect ratios and no carousel effects. Each player has a subtle static frame sized to its content, with 20px spacing instead of empty fixed-width columns. Video players keep their natural size within 500px width and 400px height, shrinking on smaller screens without cropping or stretching. Media embedded in article HTML is grouped into the matching section at display time without rewriting saved content. Draft previews also keep images and videos separate. Existing video covers are displayed in the article's video section without rewriting saved data; replace or remove the old cover before saving that article again.

Existing article slugs are preserved when editing titles. Draft table previews use the same local preview page as the editor, without publishing the draft. Replacing an unsaved article requires confirmation, and leaving or reloading the page warns about unsaved edits. During multi-file uploads, each completed file is attached immediately. If a later file fails, **Retry Upload** resumes the remaining files; already-uploaded files awaiting finalization are not uploaded again while the page remains open. Resetting the form discards this retry state. Finalization is idempotent and uses the existing upload-operation table: caught failures release the operation for retry, and an interrupted worker's lease can be recovered after ten minutes. Registered media is returned without copying over its permanent object again. No additional SQL migration is required for these recovery changes.

**R2 CORS is required** for direct uploads and image cropping. In Cloudflare, open **R2 object storage → your bucket → Settings → CORS Policy → JSON** and add a rule like the following for the production frontend origins, retaining any existing rules your bucket needs. Origins must not end with `/`. For local development, separately add the exact local origins in use.

For blog media 503 errors, match the reference ID shown in the admin error to the backend's `[blog-media] Request failed.` log. The log identifies the failing step (for example `copy-upload` or `register-media`), a sanitized error code/name and the R2 HTTP status when available. It intentionally excludes raw error messages, credentials, file contents and signed URLs. Restart the local backend after changing server code; retry once and inspect the new log rather than repeatedly retrying a persistent failure.

Image uploads detect JPEG, PNG and WebP signatures before signing so a mislabeled image uses its actual content type throughout upload and finalization, including when editing existing blogs. The file bytes are not converted. Unsupported image contents are rejected before upload; a server-side signature mismatch returns 422 rather than a misleading service-unavailable error. Failed uploads staged before this fix must be reselected after reloading the editor.

```json
[
  {
    "AllowedOrigins": ["https://vfassociates.com", "https://www.vfassociates.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Changing the bucket policy is a manual Cloudflare operation and is not performed by the application. The existing public R2 URL must serve the bucket objects; cached CORS responses on a custom domain may need purging after a policy change. A successful upload that is never attached, an interrupted upload, or an object left under `blog-staging/` may require manual review; upload operations are recorded in the existing `team_upload_operations` table. Do not remove staging objects until their signed upload URL has expired. Removing a saved blog media reference queues eligible `blogs/` objects for the existing reference-safe cleanup, which protects database references and pauses for legacy URLs. Untracked external links or URLs embedded directly in article HTML cannot be detected by cleanup.

After applying SQL and CORS, restart the API and frontend. Sign in, create a category, add a blog with an image or video, select **Save as Draft**, then publish it and check the public pages in a separate browser. To test failures, disconnect the API or block the R2 upload and confirm the editor retains the form; restore connectivity and retry. Changes to R2 CORS and live uploads are not made by automated tests.

Run `node --test backend/tests/blogs-api.test.js backend/tests/blog-categories-api.test.js backend/tests/blog-media-api.test.js backend/tests/blog-browser.test.js` for isolated tests. `backend/tests/blog-database-fixture.sql` and `backend/tests/blog-database.test.sql` are intended for a disposable PostgreSQL database.

## Team and project image cleanup

Review and run `backend/sql/media-cleanup.sql` **after** the team migration. It creates a protected queue and database guards; applying the migration does not enqueue or delete existing files. When a saved team profile removes or replaces its image, a transaction queues the old team-owned R2 object. Files still referenced by team members, project media, project updates, or blog media are not claimed. A duplicate object key or an unrecognized foreign key blocks deletion. The job guards prevent reattachment while a deletion is in progress. Do not disable these triggers or bypass them when adding future media integrations.

Cleanup pauses while any legacy image URL exists in `team_members`, `project_media`, `project_updates`, or `blog_post_media`. The admin dashboard reports up to 50 affected records. To see the complete list, run `select * from public.media_cleanup_legacy_urls();` as a database administrator. Migrate and verify the references before clearing the corresponding legacy URL; do not delete objects during migration. The protection only covers database references and these legacy columns: external bookmarks or other untracked uses of a public R2 URL cannot be detected automatically.

The backend exposes `GET /api/internal/media-cleanup` for Vercel Cron, protected by `Authorization: Bearer <CRON_SECRET>`, and `POST` on the same path for an authenticated admin with the existing origin and CSRF checks. Configure a long random `CRON_SECRET` in `backend/.env` and Vercel's backend project environment; never put it in frontend code. `backend/vercel.json` schedules one invocation daily at `0 2 * * *` (02:00 UTC, 07:30 IST). Vercel Hobby can execute within the scheduled hour rather than exactly at 02:00. Vercel must deploy the backend API project and read this configuration; no deployment is performed by these instructions.

The dashboard triggers a separate, non-blocking cleanup request after authentication and has a **Retry Failed Cleanup** button. Each invocation claims at most three jobs, deletes R2 objects idempotently and removes metadata only after a successful deletion. Failures are retried with exponential backoff; expired leases are recovered, and after eight attempts jobs enter `manual_review`. A review job continues blocking reattachment and legacy URL creation until an administrator investigates it. The button processes eligible jobs; it does not bypass backoff or reset manual-review jobs.

For local checks, run `node --test backend/tests/media-cleanup.test.js`. The SQL fixtures and `backend/tests/media-cleanup-database.test.sql` are for a disposable PostgreSQL database only. With the migrations applied and the backend running, use an admin session and the dashboard button, or invoke the cron endpoint locally with:

```powershell
Invoke-RestMethod -Uri 'http://localhost:3000/api/internal/media-cleanup' -Headers @{ Authorization = "Bearer $env:CRON_SECRET" }
```

Set `$env:CRON_SECRET` in that terminal first. The endpoint processes real queued deletions, so do not invoke it against a live database or bucket unless those jobs are intended to be processed.

## Enquiry email

- `POST /api/enquiries` validates the contact form and sends one notification to `ENQUIRY_RECEIVER_EMAIL` through the existing Resend package.
- `services/resend/email-service.js` builds the escaped HTML and text email. Customer content is never used in the email headers, and no customer confirmation email is sent.
- The endpoint does not store enquiries in a database.
- Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `ENQUIRY_RECEIVER_EMAIL` in `backend/.env`. The frontend origin must match `ALLOWED_ORIGIN`.
- Do not expose backend environment values in frontend code.

### Multi-step project enquiry popup

All ten public pages load the single shared `assets/js/public/enquiry-popup.js` component and its isolated stylesheet. The popup uses a compact, single-column form with a maximum width of 580px; the architectural branding panel is removed. It opens 1.2 seconds after page load, once per tab/browser session using `sessionStorage` key `vtf_project_enquiry_seen_v1`. Internal navigation and dismissal do not reopen it automatically. Existing **Get a Quote** buttons on all ten pages and the homepage **Get a Free Quote** button always open the same popup at Step 1 without altering their HTML or appearance. The admin and draft blog-preview pages do not load it. If sessionStorage is unavailable, a console warning explains that automatic display cannot persist across pages.

The five steps collect name, location, email/Indian mobile, main service and dependent sub-service, with optional additional details (2,000 characters maximum). Other selections require custom descriptions. Back preserves values; changing the main service clears the dependent selection. Native modal focus isolation, scroll locking, outside-click/Escape/close controls, reduced-motion styling and a scroll-accessible close button are included. A successful email-provider response displays the success screen and automatically closes it after two seconds; the Close button remains available. Errors retain values and allow retry without automatic closing.

The existing `POST /api/enquiries` accepts `kind: "project-popup"` with `name`, `city`, `email`, `phone`, `mainService`, `customMainService`, `subService`, `customSubService`, `message`, `source`, `website` (empty honeypot), `submissionId` (UUID v4) and `submittedAt` (ISO timestamp within 24 hours). Backend validation independently enforces the service hierarchy and normalizes Indian phones to `+91` plus ten digits. HTML email output is escaped. The original contact payload, validation, email template and success response remain unchanged.

Popup emails use the existing Resend credentials and configured recipient, with subject **New Website Enquiry – Vision To Future** and customer/service details, IST submission time and opening source. No new endpoint, database table, dependency or environment variable is required. Retries of unchanged details reuse a submission ID/time and stable provider idempotency key; changed details intentionally create a new request. Resend's 24-hour idempotency complements a bounded process-local success/in-flight cache. This reduces duplicate emails after uncertain responses but is not a permanent exactly-once guarantee. A fresh enquiry starts a new identity.

Popup submissions also use a honeypot and a process-local limit of ten new requests per network peer per ten minutes. This is basic protection, not a shared/distributed limiter; proxy environments may group peers. Production traffic should additionally have trusted-IP abuse controls at the existing hosting edge. Resend acceptance confirms the delivery request, not arrival in the recipient inbox.

Run `node --test backend/tests/popup-enquiry.test.js backend/tests/popup-enquiry-browser.test.js` for isolated validation, provider failure/retry/idempotency, all eleven quote actions, session behavior, responsive layouts and unchanged contact submission. Tests replace Resend with a service double; they send no real email.

For local manual checks, start the servers below and visit any public page. Dismiss the popup and navigate internally; it stays dismissed. Click **Get a Quote** to reopen it. Use DevTools Network offline mode on the final step to verify retained values, then restore connectivity and retry. With valid existing Resend settings, submit a real enquiry and check the company inbox. Use a new browser session or remove only the sessionStorage key above to repeat automatic entry. Actual inbox delivery, Safari/Firefox and browser-zoom testing remain manual deployment checks.

## Run locally

Use Node.js 22.x (the backend package supports `>=22 <23`). From the project root, copy `backend/.env.example` to `backend/.env`, fill in the required local settings and secrets, and start the API:

```powershell
node --env-file=backend/.env backend/server.js
```

In another terminal, serve the frontend on the origin allowed by `ALLOWED_ORIGIN` (the local configuration uses port 5500):

```powershell
python -m http.server 5500 --directory frontend
```

Open <http://localhost:5500/contact.html> and submit the form. The local API server invokes the same dispatcher used by the Vercel function at `api/index.js`.

## Deployment

For Vercel, configure the backend project Root Directory as `backend` and provide the backend environment variables in Vercel settings. The explicit `builds` configuration targets only `api/index.js` as one function, while a fallback route rejects non-API paths to protect backend source files. The route and request-path transform in `vercel.json` preserve the original `/api/...` path for the dispatcher, including nested routes. Deploy the commit containing these changes to a preview, then verify nested API routes, login, and that paths such as `/handlers/auth/login.js` return 404 before promoting it.

For the two production frontends, set `ALLOWED_ORIGIN=https://vfassociates.com,https://www.vfassociates.com`. No `FRONTEND_URL` is needed when `ALLOWED_ORIGIN` is set. The frontend Vercel rewrite proxies `/api/` to the backend; for direct cross-origin browser requests instead, set `window.VTF_API_BASE_URL` before loading the API clients and retain same-site hosting for admin cookies. No DNS or deployment changes are performed by the application.
