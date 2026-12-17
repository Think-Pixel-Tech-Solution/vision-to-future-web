# Vision To Future

Vision To Future is a responsive website and lightweight content-management system for a construction and planning company. The public site is built with HTML, CSS and browser JavaScript; a Node.js API connects selected features to Supabase, Cloudflare R2 and Resend.

## What the project includes

### Public website

- Company, service and project information pages: Home, About, Planning, Approval Works, Construction Works, Projects, Blogs and Contact. The home page provides the service overview.
- Responsive layouts, image/video assets, navigation, motion effects and reduced-motion support.
- A multi-step project-enquiry popup and contact form. Both send validated notifications through Resend; enquiries are not stored in a database.
- Public project, team, pricing, homepage-statistics and published-blog data served by the backend.
- Blog details and draft previews use image-only covers, an image counter and a keyboard-accessible full-screen lightbox (arrow keys to navigate, Escape to close). The public image carousel retains its existing movement. A separate Video Moments section uses static charcoal/orange cards in three, two or one columns at desktop, tablet or mobile widths; videos use native controls and `object-fit: contain`. Blog-specific presentation is isolated in `blog-experience.css` and `blog-gallery.js`.

### Admin dashboard

- Single-admin sign-in with server-side sessions stored as token hashes in Supabase; the browser receives an HttpOnly cookie.
- Dashboard overview for project, team and published-blog totals, trends and recent updates.
- Management for pricing packages, homepage statistics, team profiles, projects, blog categories, blog posts and blog media.
- Image/media uploads to Cloudflare R2 for team, project and blog content, plus reference-safe cleanup of eligible removed team/project/blog media.
- Draft and publish workflows for blogs, with conflict protection for concurrent edits.

Some older or supporting admin data remains in browser storage, including enquiries shown in the admin CMS. Browser-local content is not protected by the server login, is not shared between devices, and is not automatically imported into the database-backed features. Back up or re-enter any local-only content before clearing browser data. Supabase Auth is not used; the project implements its own single-admin session flow.

The About page temporarily stores the public team list in session storage for up to five minutes so repeat visits can display profiles immediately. It still refreshes from the API on each visit and when the page becomes visible; if a refresh fails, already displayed profiles remain visible and the error is logged.

Public homepage requests for blogs, categories, statistics, projects and pricing opt into a private browser cache for up to 15 seconds. Admin reads, errors and writes remain `no-store`; public changes may therefore take up to 15 seconds to appear in an already visited browser. This does not cache responses in a shared CDN or speed up a first visit.

The homepage loads its project, blog and pricing data as those sections approach the viewport. The embedded maps on the homepage and contact page load near the viewport, with a no-JavaScript fallback. The hero video waits for the page load event before starting viewport-controlled playback; its poster remains available immediately.

## Search metadata

Blog image and expanded-video viewers support browser Back to close the viewer without leaving the article. Closing with the close button or Escape also removes the viewer's temporary history entry.

The nine public static pages contain titles, descriptions, canonical URLs, social metadata and structured data in their HTML. A frontend Vercel function renders published blog pages using the blog editor's SEO title and description when present, with fallbacks to the article title and summary. It uses only the existing public blog API; unavailable or unpublished articles return an error rather than draft content. The function and routing require verification on a Vercel preview deployment before production use. A simple static server still serves the JavaScript-rendered blog template and does not exercise Vercel routing.

The sitemap at `/sitemap.xml` includes the public static pages, published blogs and explicitly published project pages. Existing projects stay in the public listing but have no individual page until an administrator publishes one using **Project Publishing**. These settings are separate from project lifecycle status. SEO administration for static pages is not yet implemented. No new environment variables are required.

Before deploying the project-publishing feature, apply `backend/sql/project-publication.sql` to an isolated Supabase database with the existing baseline schema and test the dashboard, publishing, unpublishing, deletion and sitemap there. For production, back up the database, apply the migration, deploy the backend, then deploy the frontend. The frontend sitemap requires the new backend endpoint; deploying frontend first will make the sitemap return 503. Verify routing and initial HTML on a Vercel preview deployment. Roll back the frontend first, then the backend; retain the table until publication data has been backed up and a database rollback has been reviewed.

## Project layout

```text
frontend/                 Static public website and admin UI
  assets/css/             Stylesheets
  assets/js/              Public, admin, and API-client scripts
  assets/images/          Site images and icons
  assets/video/           Service and project videos
backend/                  Node.js API, handlers, integrations, and tests
  api/                    API endpoints
  sql/                    Supabase migrations
  tests/                  Node.js tests and database fixtures
  .env.example            Backend environment-variable template
```

The backend API routes are also exposed as Vercel functions. `backend/server.js` provides a local HTTP server that dispatches to the same handlers.

## Local setup

### Prerequisites

- Node.js **22.x** (the backend declares `>=22 <23`).
- Python 3 for the built-in static file server, or another static web server.
- Supabase and Cloudflare R2 accounts for database-backed management and media uploads.
- A Resend account and verified sender for real enquiry-email delivery.

### Install and configure

Run these commands from the repository root in PowerShell:

```powershell
npm ci
Copy-Item backend\.env.example backend\.env
node backend\utils\generate-admin-password-hash.js
```

The password-hash utility prompts for an admin password of at least 12 UTF-8 bytes and prints a scrypt hash. Put that hash and your chosen username into `backend\.env`. Fill in the local values and integrations you intend to use:

| Variable(s) | Needed for |
|---|---|
| `PORT=3000`, `ALLOWED_ORIGIN=http://localhost:5500` | Local API and browser origin |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | Admin sign-in |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Admin sessions and database-backed features |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME`, `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_PUBLIC_URL` | Team, project and blog media |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ENQUIRY_RECEIVER_EMAIL` | Sending contact and project-enquiry notifications |
| `SESSION_DURATION_HOURS` | Optional session lifetime; defaults to 24 hours |

Keep `backend\.env` private and never put service-role keys, R2 credentials or email-provider keys in frontend code. Blank or unused integrations can be left unset, but the corresponding features will not work until configured. The public website can be served without credentials; API-backed pages and the admin dashboard require the applicable backend settings.

### Prepare Supabase and R2

Database-backed features need their SQL migrations applied in the Supabase SQL Editor. For a full local feature setup, apply these once in order:

1. `backend/sql/team-management.sql`
2. `backend/sql/media-cleanup.sql`
3. `backend/sql/project-management.sql`
4. `backend/sql/blog-categories.sql`
5. `backend/sql/blog-management.sql`

These scripts extend an existing database; they do not create every base table. In particular, the project expects the `admin_sessions`, `pricing_packages`, `homepage_stats`, `team_members`, `media_assets`, project and blog tables to already exist. The admin-session table must have RLS enabled and deny access to `anon` and `authenticated`; the backend accesses it with the service-role key. Provision the baseline schema before using a new Supabase project. Apply `backend/sql/admin-login-rate-limit.sql` before production deployment; local development uses an in-process login limiter. Do not run database fixtures or destructive experiments against production. The SQL test fixtures are intended for a disposable database.

For blog uploads and image cropping, configure the bucket's R2 CORS policy to allow the exact local origin `http://localhost:5500` with `GET` and `PUT`, as well as `Content-Type` and exposed `ETag` headers. The bucket must also be reachable through the configured public R2 URL. Team and project image uploads are limited to 4 MiB; blog media supports larger direct uploads. See [backend/README.md](backend/README.md) for the full CORS example, migration details, cleanup behavior and feature-specific requirements.

### Start the app

The HTML pages reference committed minified copies of the shared stylesheet and public script. After editing `frontend/assets/css/style.css` or `frontend/assets/js/public/main.js`, run `npm run build:public-assets` and commit the regenerated `style.min.css` and `main.min.js` alongside their sources. Update the asset version in page references when deploying changed minified files.

Open two terminals at the repository root. Start the API:

```powershell
node --env-file=backend/.env backend/server.js
```

Serve the frontend on the origin configured in `ALLOWED_ORIGIN`:

```powershell
python -m http.server 5500 --directory frontend
```

Visit <http://localhost:5500/>. Open <http://localhost:5500/admin/login.html> to sign in, or visit <http://localhost:5500/contact.html> to test the contact form. On `localhost` and `127.0.0.1`, the frontend API clients automatically use port `3000`; `window.VTF_API_BASE_URL` can override this when the API is elsewhere.

Public pages share the About-style loader, with a five-second fallback; the homepage keeps its separate two-second introductory logo animation for the initial visit. The Projects, Pricing and Blogs pages signal readiness from their existing public data requests. Directional content and team-card reveals respect reduced-motion preferences and do not require a separate animation library.

### Test locally

The project uses Node's built-in test runner; run focused isolated tests from the repository root, for example:

```powershell
node --test backend/tests/login-browser.test.js
node --test backend/tests/admin-overview.test.js backend/tests/admin-overview-browser.test.js
node --test backend/tests/team-api.test.js backend/tests/project-api.test.js
node --test backend/tests/blogs-api.test.js backend/tests/blog-categories-api.test.js backend/tests/blog-media-api.test.js
node --test backend/tests/popup-enquiry.test.js backend/tests/popup-enquiry-browser.test.js
```

These tests stub external services or use fixture responses and do not send real email or upload to R2. Tests named `*.integration.test.js` connect to the configured Supabase project and may write temporary test records; run them only against a non-production test project with the required schema. SQL fixture tests likewise require a disposable PostgreSQL database. The root `npm test` script is currently a placeholder, so use `node --test` with the desired test files.

For a manual end-to-end check, sign in, save one database-backed change (for example a homepage statistic or pricing package), then confirm it on its public page. Test uploads only after applying the migrations and configuring R2. To test enquiries, use valid Resend credentials and verify the configured recipient; successful API acceptance does not guarantee inbox delivery. More feature-specific checks are documented in [backend/README.md](backend/README.md).

## Deployment

The frontend is static and needs no build step. For separate Vercel projects, set the frontend project's **Root Directory** to `frontend` and the API project's **Root Directory** to `backend`. Configure backend environment variables in the backend project's settings; `ALLOWED_ORIGIN` accepts comma-separated exact frontend origins, for example `https://vfassociates.com,https://www.vfassociates.com`. Keep the frontend and API on the same site for the current `SameSite=Strict` admin cookie. The frontend Vercel rewrite proxies `/api/`; to use the API directly instead, define `window.VTF_API_BASE_URL` before the frontend API scripts load.

The frontend Vercel function serves `https://vfassociates.com/sitemap.xml` using clean public page URLs and published blog slugs from the public blog API. It caches successful results for up to five minutes and returns HTTP 503 rather than an incomplete sitemap if the API is unavailable. Project details are overlays without individual public URLs. `frontend/robots.txt` advertises the sitemap and disallows admin, preview and API paths; crawler directives do not provide access control. Blog details are rendered in the browser, and the HTML pages do not currently specify canonical link elements.

The homepage and planning page use separate `*.optimized.mp4` copies; the original videos remain in `frontend/assets/video`. The copies use H.264 with fast-start MP4 metadata, CRF 26 at up to 1280 pixels wide for the hero and smaller planning clips, and CRF 23 at up to 1920 pixels wide for the two original 4K clips. Decorative videos load near the viewport, play while visible, and pause off-screen or when reduced motion is enabled. The hero and service-card posters remain visible while their videos load. The footer uses a 640-pixel WebP logo for its 320-pixel display, with the original PNG as a fallback.

On the homepage, hero statistics begin loading immediately; projects, pricing, and blog data are requested when their sections approach the viewport. The footer background uses a high-quality WebP with the original PNG fallback.

Vercel's default static asset responses revalidate in the browser (`max-age=0, must-revalidate`). For longer browser caching, use content-hashed filenames before applying long-lived immutable cache headers. Verify Cloudflare R2 object response headers and availability independently before changing R2 cache or access settings.

Before deploying, apply the required Supabase migrations, configure R2 public access and CORS, set the production Resend credentials, and apply the shared admin-login rate-limit migration. `backend/vercel.json` schedules media cleanup daily; configure a strong `CRON_SECRET` in the backend environment. See [backend/README.md](backend/README.md) for deployment constraints and security details.
