# Agent.md

This file provides guidance to coding agents when working with code in this repository.

## Scope and workspace rules

Website commits, pushes and deployments concern only this directory (`/Volumes/A/Tools/KS/Kssmi/kssmi-site`) and its GitHub repository (`kssmicom/kssmi-site`). Skills, references, guides and temporary materials outside this directory are outside that online repository; do not include them in website commits/pushes/deployments or initiate a website release merely because they changed.

Keep agent skills in `/Volumes/A/Tools/KS/Kssmi/.agent/SKILLS/`, outside this repository. Do not create `.agent/` or `.agents/` inside the website, or copy local agent settings here. Before removing misplaced material, inspect references and preserve useful skills/configuration outside the website with a recoverable task archive under `Kssmi/tep/`.

Read [the workspace guide](../Agent.md) and [the workspace rules](../../AGENTS.md) first. This is the independent website Git repository; the outer repository's website pointer is not the website working-tree status.

Only genuinely temporary documents, one-off scripts, fixtures, test databases, reports, auxiliary logs, screenshots and downloads belong under `D:\Desk\Desk\Tools\KS\Kssmi\tep\<task>\`. Formal source, dependencies, configuration, maintained tests and persistent data stay in their normal project locations. Native development/build output (`.astro`, `dist`, dependency/tool caches and standard test output) also stays in the project. Do not copy the entire project into `tep` just to relocate standard outputs. Inspect each tool's actual paths and redirect incidental temporary materials when needed.

Use current source and configuration as the authority. Historical reports and deleted `fixing/tools/` utilities are not current validation instructions. This guide does not authorize commits, pushes, merges, deployments or production changes beyond the current conversation's authorization.

## Project Overview

**Kssmi** is a multilingual B2B eyewear manufacturing website with an Astro static frontend and PHP services. It targets optical retailers, boutique shops and eyewear brands. Dependency versions and runtime requirements are defined by the repository configuration below.

**Website:** https://kssmi.com
**Repository:** https://github.com/kssmicom/kssmi-site

## Tech Stack

- **Astro 7** - Static site generator with content loaders
- **Tailwind CSS 4** - Utility-first styling through the Vite plugin
- **TypeScript** - Full type safety
- **Fuse.js** - Client-side fuzzy search
- **Pagefind** - Static site search (via astro-pagefind)
- **17 Languages** - EN, IT, ES, FR, DE, PT, RU, JA, TR, AR, KO, ZH, HI, VI, JV, MS, TG
- **Cloudflare Turnstile** - Anti-spam protection for forms
- **Node.js 24+** - See `package.json`, `package-lock.json` and `.nvmrc` for exact requirements
- **PHP backend** - Inquiry delivery, short links and visitor analytics; static Astro output does not replace the PHP runtime

## Local Preview, Production Build and Publication

The user's usual double-click entry for opening the local website is
`Local-Start.vbs`. Do not confuse local development preview with generating
a production artifact or publishing the site.

| Entry | Actual behavior |
|---|---|
| `Local-Start.vbs` | Starts Astro directly in the original project, watches source edits, waits for `/product`, then opens `http://127.0.0.1:4322` |
| `Local-Start.bat` | Same managed preview on `127.0.0.1:4322` with console feedback |
| `Local-Start-Fresh.bat` | Stops only this project's managed preview, archives known untracked caches to `tep`, then restarts in the original project; preserves `dist` and source |
| `Local-Stop.bat` | Stops only the authenticated managed preview for this source directory; never kills processes by executable name |
| `Local-Start.command` | macOS entry delegating to `scripts/local-dev.mjs` on `127.0.0.1:4322` (`--strictPort`); never adopts or kills unmanaged port occupants |
| `Local-Stop.command` | macOS entry delegating to `scripts/local-dev.mjs stop`; stops only the authenticated managed session and leaves legacy or foreign listeners untouched |
| `start-servers.bat` | Managed preview on `127.0.0.1:4322` plus loopback PHP on `127.0.0.1:4325` (`--php-port` configurable), both using the original project; no automatic dependency installation |
| `Build-Site.bat` | Calls `scripts/build-local.ps1` to run npm build in the original project; output is `dist`, standard caches stay in the project, auxiliary logs/temp stay in `tep`; no Git restoration, commit or push |
| `Cleanup-Logs.bat` | Reviews allowlisted untracked logs and this project's completed temporary tasks; standard build/cache directories are preserved; selected candidates go to the Recycle Bin; tracked files, credentials, data, links and other tasks are preserved |
| `push-main.bat` | Checks repository, main branch, origin and remote tip; lets the user choose eligible files, review them and confirm PUSH; commits only the selection and verifies the remote after push |

### Read-Only GitHub Actions Status Check (No `gh` CLI Required)

After every authorized website push, automatically monitor workflows for that exact commit SHA through a terminal result, including production verification and final release signoff. The user does not need to repeat "monitor Actions" or "read-only" or approve status/log queries. Monitoring is read-only by default: inspect statuses, logs, evidence and public pages; do not rerun, cancel, dispatch workflows or change settings/production unless those actions are separately authorized. Follow the [workspace publication boundaries](../Agent.md#网站与发布状态): Skills and local-only tooling are not website deployment content.

`kssmicom/kssmi-site` workflow runs and job steps are publicly readable via the unauthenticated GitHub REST API. Even when `gh` CLI is not installed locally, check deployment status directly after pushing `main` until the matching `Deploy KSSMI Site` run reaches a terminal result. Report success only after `conclusion: success` and live production URL verification (`https://kssmi.com/...`), instead of asking the user to check manually:

```bash
curl -fsSL "https://api.github.com/repos/kssmicom/kssmi-site/actions/runs?per_page=5"
curl -fsSL "https://api.github.com/repos/kssmicom/kssmi-site/actions/runs/<run_id>/jobs"
```

Note: `/actions/runs` and `/actions/runs/<run_id>/jobs` are readable without authentication, whereas `/actions/jobs/<job_id>/logs` requires authentication even on public repositories (`HTTP 403` otherwise). GitHub SSH only handles Git transport and cannot query the Actions logs endpoint; to read job logs in read-only mode without opening a browser or asking the user to copy logs, fetch the local Git HTTPS credential via `git credential fill` (`protocol=https`, `host=github.com`) and pass it as a `Bearer` token — **never print, echo, or write the token to disk**:

```bash
token=$(printf "protocol=https\nhost=github.com\n\n" | git credential fill 2>/dev/null | awk -F= '/^password=/{print $2; exit}')
curl -fsSL -H "Authorization: Bearer $token" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/kssmicom/kssmi-site/actions/jobs/<job_id>/logs"
```

Preview state, control files, PHP configuration/router and auxiliary logs
are under `tep`; Astro caches and build output stay in the original project. Both
Windows and macOS managed launchers bind `127.0.0.1` (`4322` default for Astro,
`4325` default or `--php-port` for PHP), refuse to take over or kill an unmanaged
occupied port, and do not adopt legacy shell-started servers (stop any legacy
server manually after verifying its PID and command).
Fresh preserves previous task records; cleanup is a separate reviewed
action. Do not run any launcher as part of a read-only check.

Port checks cover both IPv4 and IPv6 loopback. The browser opens the explicit
IPv4 loopback address to avoid selecting a different IPv6-only service.
The PHP entry locates the installed runtime (PATH, the workspace tools PHP
folder, or KSSMI_PHP_BINARY), writes its ini/upload/session/error paths under
the task directory, checks required extensions and verifies the running PHP
server with a one-time response from a router stored under `tep`. Fresh preserves PHP mode
when it was enabled. It does not change system PATH or global php.ini.

The push helper refuses an already-staged index, unfinished Git operations,
unexpected remotes, generated/private files and changes made during review.
An explicitly reviewed deletion of the legacy tracked root build log is
allowed; its contents and new log files remain excluded.
Selections must include new or locally changed supporting scripts required
by a chosen launcher/helper; incomplete launcher sets are refused before
staging rather than expanded silently.
It never pulls, merges, switches branches, resets or force-pushes. A failed
push leaves its local commit intact; a later run can review/retry existing
unpushed commits without creating another commit. It does not itself run
tests or wait for deployment signoff, and never labels a successful push as
a successful deployment. Do not run it to test its implementation: use only
the isolated local bare-repository regression tests.

Windows launcher regression coverage is in `tests/local-tooling.test.mjs`
(`node --test --test-concurrency=1 tests/local-tooling.test.mjs`). It creates
disposable source fixtures and local bare remotes under `tep`; those test
commits/pushes never target the real website repository or GitHub. It also
checks native source serving, cache refresh, owned-process shutdown, PHP configuration,
port conflicts and reviewed cleanup. Real mail delivery is not part of it.

Commands are defined in `package.json`. Run standard dev/build/test commands in the original project. Only incidental one-off materials and auxiliary logs need task paths under `tep`.

```bash
# Development
npm run dev                 # Start dev server at localhost:4321

# Production build entry point (normal output is project dist/)
npm run build              # Full build with validation
npm run preview            # Preview production build locally

# Utilities
npm run validate           # Run content validation script only
npm run validate:product-localizations  # Full-catalog multilingual product structure check (also a prebuild gate)
npm run prebuild           # Run all pre-build scripts (validation, llms.txt, sitemap)
```

## Architecture Overview

### Preserve the structure for future content

The owner explicitly confirmed on 2026-11-15 that existing site structure is
being retained for future content. Empty collections, placeholder pages,
`noindex`, low traffic or current 404 reports do not authorize retiring a
section or language.

- Preserve existing routes, content collections, templates, navigation and
  language structure, including the blog and eyewear sections. Do not remove
  these merely to reduce SEO errors or avoid a redirect in navigation.
- The owner permits 301 redirects while the underlying structure remains.
  A redirect does not mean that the section is permanently retired, and must
  not be used as justification to delete its route, template or navigation.
- Before publishing content at a previously redirected URL, check both exact
  and prefix redirects in Cloudflare and the origin. Remove or narrow matching
  redirects so that the new page is reachable; a rebuild alone does not remove
  Cloudflare redirects. Review the applicable `noindex` and sitemap policies
  when the content is ready for indexing.
- Keep current redirects and structural edits separate: the confirmation to
  preserve structure does not itself request reverting all redirects or adding
  new broad redirects. Any proposal to retire a section requires a new,
  explicit owner decision.

### Content Collections

Defined in `src/content.config.ts` using content loaders:

| Collection | Location | Purpose |
|------------|----------|---------|
| `products` | `src/content/products/` | Product markdown files |
| `collection` | `src/content/collection/` | Landing pages, about, contact |
| `faq` | `src/content/faq/` | FAQ hub and topic pages |
| `blog` | `src/content/blog/` | Blog posts |
| `feature` | `src/content/feature/` | Eyewear landing/feature pages |
| `category-product` | `src/content/category-product/` | One Markdown file per category with multilingual SEO fields |

### Hybrid Content Architecture

**Products** use product folders containing one Markdown file per language:
```
src/content/products/
└── ks-6134-acetate-optical-frame/
    ├── ks-6134-acetate-optical-frame.en.md
    ├── ks-6134-acetate-optical-frame.it.md
    └── ...
```

**Landing pages** have page-specific metadata and section files under `src/content/collection/{page}/`. Inspect the existing page and schema instead of assuming an English-only three-file split.

**FAQ** mirrors the Product listing architecture (left sticky topic/subtopic sidebar + right FAQ card grid). Hub metadata and sidebar taxonomy live at `src/content/faq/index/faq.{lang}.md`; individual FAQ articles live in article folders `src/content/faq/<slug>/<slug>.{lang}.md` with `faqTopic` and `faqSubtopic`. See `src/components/faq/faqData.ts`, `FaqSidebar.astro`, `FaqCard.astro`, `src/components/pages/FAQPage.astro` and `FAQDetailPage.astro`. Maintain translated content in Markdown, not a hardcoded Q&A array in a component.

### Internationalization (i18n)

Configured in `astro.config.mjs`:
- Default locale: `en` (no prefix)
- Other locales: prefixed (`/it/`, `/fr/`, etc.)
- RTL support: Arabic (`ar`) uses RTL layout
- Translations in: `src/translations/index.ts` (17 language objects)

**Blog translation routing (do not regress):** Blog article pages are generated only for languages that have a matching `src/content/blog/<slug>/<slug>.<lang>.md`. Non-English blog listings show only translated posts; blog sitemaps and article hreflang include only existing translations plus `x-default`. Blog hub pages remain across all 17 languages, and blog filter pages follow the translations that exist. This exception is enforced by `src/components/blog/blogData.ts`, `src/pages/[lang]/blog/[...path].astro`, `src/pages/[lang]/blog/index.astro`, `src/scripts/generate-sitemap.js`, `scripts/validate-hreflang.mjs` and `scripts/validate-final-artifacts.mjs`; every other indexable page type still requires the full 17-language hreflang matrix. `BlogDetailPage.astro` passes the article's available languages to `Header.astro` (`availableLangs` + `languageFallbackPath="blog"`), so a language switch for an untranslated article lands on that language's blog hub instead of a missing article URL.

### Locale Detection in English-Tree Pages (CRITICAL)

English-tree pages (those without `[lang]` prefix, e.g., `product/index.astro`) use a standard
locale detection block as a safety net when Astro routes non-English URLs to the English tree:

```js
let lang = 'en';
// Detect locale from URL — Astro may route prefixed URLs to English route tree
const LANGUAGES = ['it','es','fr','de','pt','ru','ja','tr','ar','ko','zh','hi','vi','jv','ms','tg'];
const urlPath = Astro.url.pathname;
for (const l of LANGUAGES) {
  if (urlPath.startsWith('/' + l + '/') || urlPath === '/' + l) {
    lang = l;
    break;
  }
}
const currentPath = lang === 'en' ? '' : lang + '/';
```

**CRITICAL**: This must be placed OUTSIDE `getStaticPaths()` — `Astro.url` is not available inside `getStaticPaths`.

### Image Architecture (CRITICAL)

All images are stored in `public/media/` for stable SEO URLs:

```
public/media/
├── products/{sku}/          # Product images
├── faq/{slug}/              # FAQ article cover and Q&A illustrations
├── blogs/                   # Blog covers
├── collection/              # Landing page images
├── certifications/          # Certification assets
├── icon/                    # Shared icon assets
└── global/                  # Logos, icons, banners
```

**Frontmatter format:**
```yaml
cover: "/media/products/ks-6134-acetate-optical-frame/oem-odm-customized-acetate-optical-frame-ks-6134-1.webp"
gallery:
  - "/media/products/ks-6134-acetate-optical-frame/oem-odm-customized-acetate-optical-frame-ks-6134-2.webp"
```

**Product image derivatives:** policy is fixed and centralized in
`src/config/image-variants.mjs` (frozen `VARIANT_SPECS`, EXIF-aware dimension
math, and manifest provenance helpers). Every original under `products/` must
have a same-basename `-400.webp` card variant (600×600 bounding box, WebP
quality 85, `recipe: kssmi-v2:card:600x600:inside:noenlarge:rotate:webp:q85:e5`)
and `-240w.webp` gallery thumbnail (240×240 bounding box, WebP quality 80,
`recipe: kssmi-v1:thumb:240x240:inside:noenlarge:rotate:webp:q80:e5`).
The optimizer uses EXIF `.rotate()`, `fit: 'inside'`, `withoutEnlargement: true`
and WebP `effort: 5`; these are maximum dimensions, not a requirement to crop
or stretch every source into a rectangle. Generate derivatives from originals,
never enlarge an old thumbnail. The gallery displays thumbnails at 64×64 CSS
pixels; the larger asset supports high-density screens.

- Keep frontmatter, main gallery images and sitemap image URLs pointed at
  originals. Use `cardSrc` / `thumbSrc` from `src/utils/image.ts` (and
  `src/pages/api/search-index/[lang].json.ts` via `cardSrc`) for their
  respective display contexts; these helpers resolve `-400.webp` and
  `-240w.webp` sidecars for `.webp`, `.jpg`, `.jpeg` and `.png` originals and
  fall back to the original path when a derivative is absent at render time.
- Exclude `-400`, legacy `-120w` and current `-240w` derivatives as well as
  `-poster` assets from original discovery; `scripts/optimize-images.mjs` is
  sidecar-only and never re-encodes or deletes originals. Preserve these
  exclusions even if legacy `-120w` files are later removed. Do not use derived
  suffixes in original image names or product directory names, and do not keep
  multiple extensions (e.g. `.jpg` + `.png`) for the same basename.
- `scripts/optimize-images.mjs` writes `{ sourceHash, outputHash, recipe, size, date }`
  provenance into `scripts/.optimize-manifest.json`. It automatically skips
  derivatives whose `sourceHash`/`outputHash`/`recipe` match and regenerates
  provenance-tracked derivatives whose original, output, or recipe changed, but
  never silently overwrites or forges hashes for unverified existing files
  without explicit `--target <relPath> --force`.
- Legacy `-120w.webp` assets are retained but no longer generated or required.
  Removing them is a separate reviewed change.
- `npm run validate:image-variants` (`scripts/validate-image-variants.mjs`) is a
  strict read-only gate required by `prebuild`. It verifies manifest validity,
  exact disk filename casing, real decoded WebP format, post-EXIF dimensions
  within bounding boxes (`±1px` rounding tolerance), `sourceHash`/`outputHash`/
  `recipe` provenance, same-basename collisions, and product Markdown
  `cover`/`gallery` `/media/products/...` refs (exact disk casing, originals
  only). Still verify visual appearance when replacing assets; a render-time
  fallback is not permission to omit verified derivatives.
- `npm run validate:rendered-product-media` (`scripts/validate-product-rendered-media.mjs dist`)
  is a read-only post-build gate at the end of `build` (after language pruning
  and final-artifact checks). It reconciles every multilingual built product page
  against Markdown `cover`/`gallery`, KS gallery markup (`[data-product-gallery]`,
  `[data-gallery-main-image]`, `[data-gallery-dialog-image]`,
  `[data-gallery-index]` / `data-full` order), thumbnail `-240w.webp` targets,
  legal empty-media placeholders, and exact-case `dist/media` files, while
  accounting for non-product catalog/category/pagination/redirect routes.

### Product ranking

Use the workspace [product-ranking skill](../.agent/SKILLS/product-ranking/SKILL.md) and [catalogue guide](docs/catalog-ranking.md) for selections and expiry. All locales share src/config/product-selection.json. Do not use legacy featured flags to manage placements.

### Product Naming Convention

Use the shared internal product-sku-registry skill before assigning a new KS number.
The initial mixed allocation starts at KS-6001. Numbers are globally unique and never reused.
Use one slug across all locales. Match media directories to content slugs and include the lowercase KS number in every image, derivative and poster filename. Keep old image redirects. Product type comes
from product data, independent of SKU. Keep the private registry outside this repository.

### URL Structure

| Page Type | Pattern | Example |
|-----------|---------|---------|
| Product List | `/product/` or `/{lang}/product/` | `/product/`, `/it/product/` |
| Product Detail | `/product/{slug}` or `/{lang}/product/{slug}` | Preserve the current product slug |
| Category | `/product/{category}` | `/product/optical-frames/` |
| Blog List | `/blog/` or `/{lang}/blog/` | `/blog/`, `/zh/blog/` |
| Blog Detail | `/blog/{slug}` or `/{lang}/blog/{slug}` | `/blog/manufacturing-tips/` |
| Blog Category | `/blog/{category}` | `/blog/material-science/` |
| Eyewear List | `/eyewear/` or `/{lang}/eyewear/` | `/eyewear/`, `/fr/eyewear/` |
| Eyewear Category | `/eyewear/{category}` | `/eyewear/titanium-sunglasses/` |
| Landing Page | `/{slug}` or `/{lang}/{slug}` | `/about-us/`, `/it/about-us/` |

## Empty Collection Guards

Collections without content (blog, feature) use guards in `getStaticPaths` to prevent empty page generation:

```js
// In getStaticPaths, add early return when collection is empty:
const allProducts = await getCollection('blog');
if (allProducts.length === 0) return [];  // generates 0 pages
```

This prevents empty category pages when `src/content/blog/` or `src/content/feature/` have no matching content.
When content is added, the guard is skipped automatically — no code change needed.

Affected files: `blog/[category]/[...page].astro`,
`eyewear/[category]/[...page].astro`, and their `[lang]` counterparts.
The English listing routes `blog/[...page].astro` and `eyewear/[...page].astro`
plus their `[lang]` counterparts ([lang]/blog/[...page].astro,
[lang]/eyewear/[...page].astro) ALWAYS generate the base path: with content
they render the real listing; with an empty collection they render a noindex
"under construction" placeholder (`SectionPlaceholder.astro`, reuse of the
translated About copy) so nav entries resolve for every language without
shipping dead links or indexable empty pages. Comparators and `PAGE_SIZE`
come from the shared `src/utils/listingSort.js` module (getStaticPaths is
hoisted out of the component scope and cannot see page-level consts).

Also applied in `scripts/generate-sitemap.js` to skip empty blog/feature sitemaps.

## Key Components

Located in `src/components/`:

- **Header.astro** - Navigation with language picker
- **Footer.astro** - Multi-column footer with translations
- **ProductCard.astro** - Product grid card
- **Search.astro** - Fuse.js search component
- **InquiryForm.astro** - Contact form with Turnstile
- **FormTurnstile.astro** - Turnstile widget + page-lifecycle controller for the inquiry and 404 forms
- **TurnstileApiLoader.astro** - Shared, retryable Turnstile API loader (in Layout `<head>`)
- **LanguagePicker.astro** - Language switcher
- **TechnicalSpecs.astro** - Product specifications display
- **FAQPage.astro / FAQDetailPage.astro** - FAQ card listing hub and article detail pages in `src/components/pages/`

## ClientRouter Scripts & Turnstile (CRITICAL)

`Layout.astro` enables Astro's `<ClientRouter />`, so most link clicks swap the
page body without a full reload (language switches and links to missing pages
included — the router swaps 404 responses too).

### How inline scripts behave on soft navigation
- Astro remembers every executed script by its **text** (inline) or **src** and
  skips it on later pages unless it has `data-astro-rerun`.
- `define:vars` puts the values into the script text, so a script with
  per-language vars runs once **per language** and each run's
  `astro:page-load` listener stays registered forever. With N languages
  visited, N listeners act on every page — the last one wins.
- Rule: a script that must (re)initialize each page keeps **identical text on
  every page**, reads per-page/per-language data from the DOM (e.g. a
  `data-i18n` JSON attribute), and binds via `astro:page-load` with a
  per-element guard (`el.dataset.submitBound`). Never clone/replace a form to
  drop listeners — it also replaces any widget inside it.
- Window `load` fires the first `astro:page-load`; `astro:before-swap` is the
  place to clean up the old page.

### Turnstile
- Load the API only through `window.__kssmiTurnstileApi()` (TurnstileApiLoader).
  It requests the API once per document and retries after a failure/timeout.
- Form widgets only via `<FormTurnstile lang={lang} />`. It keeps
  `window.turnstileToken` / `window.turnstileWidgetId` pointed at the current
  page's widget, shows a localized retry button if the API cannot load, and
  ignores stale render attempts. Do not add `onTurnstileLoad` or a second
  `api.js` `<script>`.
- VisitorTracker's `vjt_capability` widget is separate (own instance and proof
  queue) and only shares the loader. It uses its **own Invisible-mode key
  pair**: `PUBLIC_VJT_TURNSTILE_SITE_KEY` (GitHub secret → build) and
  `vjt_turnstile_secret` (server `private_config.php`). Forms keep
  `PUBLIC_TURNSTILE_SITE_KEY` / `turnstile_secret`. Never fall back from one
  pair to the other; a missing VJT key or secret only disables statistics.
- A VJT proof must never ask the visitor to interact. On
  `before-interactive-callback`, error, unsupported, timeout callbacks or the
  15 s timeout the attempt is ended (widget removed, late callbacks ignored)
  and the tab stops requesting proofs for 30 minutes (sessionStorage
  `kssmi_vjt_proof_cooldown_until`).
- `astro dev` disables Turnstile entirely; verify with a build. Use Cloudflare
  test sitekeys (`1x00000000000000000000AA` always passes) on localhost — the
  production key fails there with error 110200.
- Pre-build policy scripts check form source text (`newForm`,
  `window.turnstile.reset(window.turnstileWidgetId);`, `const result = await
  response.json();`). Keep those names when editing the forms.

### Consent record and VJT consent cycles (ConsentController)
- `src/components/ConsentController.astro` (in Layout `<head>`, before
  VisitorTracker) is the **only writer** of `localStorage['cookie-consent']`.
  Every write goes through `mutateConsent()`, which reads, computes and writes
  inside the Web Lock `kssmi-consent-state`. Never call
  `localStorage.setItem('cookie-consent', …)` elsewhere; `validate:dom` fails
  the build if you do. UI code calls `window.__kssmiConsent.set({analytics, ads})`.
- Record: `{v:2, analytics, ads, rev, cycle?, cleanup?}`. Each analytics grant
  gets a new random `cycle`; `vjt-capability.php` requires `consent_cycle` and
  only continues an identity whose signed `cyc` claim matches. Withdrawal
  creates `cleanup {id, attempts, status}` and calls `/api/vjt-forget.php` to
  expire both identity and contact HttpOnly cookies (max 5 attempts, at most
  one per page load, generation-checked).
- `vjt-tracker.js` stores its keys as `{c: cycle, v: value}` and checks
  `cycleIsCurrent()` before every send. `VJTTracker.enabled` is derived from
  `__kssmiConsent.trackingCycle()`.
- Lock order is `kssmi-vjt-identity` then `kssmi-consent-state`; never await
  the network while holding the state lock. Browsers without Web Locks do not
  run VJT at all.
- The "Cookie Settings" button belongs to the controller; `cookie-banner.js` is
  UI only and is loaded on demand (`window.__kssmiCookieBanner.openPreferences`).
- Contact navigation remains usable when analytics is refused, but contact
  credentials and events must follow the current analytics consent cycle.
  Preserve the identity lock and in-flight request protections in
  `public/js/vjt-contact-core.js`.
- Inquiry privacy consent is separate from optional analytics/marketing
  consent. Preserve server-side notice-version checks and consent receipts;
  a required front-end checkbox alone is not sufficient.
- Current regression coverage lives in `scripts/test-contact-consent.mjs`,
  `scripts/test-contact-consent-http.php`, `scripts/test-inquiry-privacy.php`
  and `tests/browser/`. The old `fixing/tools/r6-test/` tree has been removed.

### Build and test side effects
- Build and dev commands normally write `dist/`, `.astro/`, generated public
  resources and other caches. Prebuild also generates sitemap and llms files.
  These standard outputs stay in their normal project locations.
- Do not blindly restore generated files: compare before/after state and
  preserve user changes. `Build-Site.bat` calls `scripts/build-local.ps1`
  in the original project; prebuild may update generated public resources.
  Only auxiliary logs and process temporary directories are placed in `tep`.
  The helper reports the real exit code and never performs Git restoration.
- PHP tests, Playwright and browsers can write databases, results, traces and
  caches outside their working directory. Inspect the relevant scripts and
  configure output and process-local temporary paths; setting TEMP alone
  does not redirect every tool.
- Do not freeze a historical build duration into the work plan. Choose
  validation appropriate to the actual change; documentation-only edits do
  not require a full build.

## Pre-Build Validation

The `scripts/validate-content.mjs` script runs before build across all 6
collections defined in `src/content.config.ts` (`products`, `collection`, `faq`,
`blog`, `feature`, `category-product`) to check:
- UTF-8 BOM markers
- YAML frontmatter syntax and mapping structure
- Duplicate keys
- Array formatting and `gallery: null`
- File readability and required collection directories (`blog` and `feature` allow legitimate empty collections)

Hard errors, unreadable files, and missing directories exit non-zero; warnings
(such as CRLF line endings or `gallery` duplicating `cover`) remain non-blocking.
Run manually: `npm run validate`

## Dynamic Search (Fuse.js)

Search uses lazy-loading from pre-built JSON endpoint:
- Search index served via `/api/search-index/{lang}.json` (static, rebuilt on each deploy)
- Fuse.js loaded on first search input focus (lazy import)
- Do not reintroduce the full search index as inline JSON in page HTML
- Rebuild required after product changes

## Development Server Features

Astro's built-in `glob` content loader watches `src/content/` (with Vite polling enabled in `astro.config.mjs`) and incrementally reloads added, updated, or removed content entries without clearing `.astro/data-store.json` or restarting the server.

## Content Workflow

### Adding a Product

1. Inspect a current product folder and the schema in `src/content.config.ts`.
2. Add stable image assets under `public/media/products/`, following the
   current product's naming and URL conventions.
3. Generate the required sidecar derivatives with
   `node scripts/optimize-images.mjs --target products/<sku>` after previewing
   with `--dry-run`. The script keeps `.webp`/`.jpg`/`.jpeg`/`.png` originals
   strictly read-only (never re-encoded or deleted), rejects corrupt manifests
   and same-basename/output collisions before any write, and writes
   `-400.webp` / `-240w.webp` variants plus `scripts/.optimize-manifest.json`
   atomically. Do not run it as part of a read-only check, never clear
   `scripts/.optimize-manifest.json`, and use `--force` only with `--target`
   when deliberately regenerating a replaced original's sidecars.
4. Create the matching content folder under `src/content/products/` and
   maintain all 17 language entries, product facts and SEO metadata.
5. Run `npm run validate`, `npm run validate:image-variants`, and
   `node scripts/validate-product-localizations.mjs <sku>` (or
   `npm run validate:product-localizations` for all SKUs, plus
   `npm run validate:translations` when UI/FAQ copy changes). Check new
   assets decode, have the expected dimensions/aspect ratio and look correct.
   Review the diff to confirm unrelated originals and variants were preserved;
   include the required new originals, `-400` and `-240w` files together in
   any authorized commit. Temporary test materials stay under `tep`.
6. Validate language routing, image URLs and search output in the compliant
   local workspace; a dev-server refresh alone is not acceptance. A full
   build runs the variant gate and the full-catalog localization gate (both
   in `prebuild`) but does not generate missing image variants.
   Commit, push and production deployment still need session authorization.

### Adding a Landing Page or FAQ Article

1. Inspect the same type of existing page, its schema, loader and components.
2. Follow its current metadata/section layout under `src/content/collection/`
   rather than imposing an English/other-language split.
3. For FAQ articles, follow `faqData.ts`: create `src/content/faq/<slug>/<slug>.{lang}.md`
   with `faqTopic`, `faqSubtopic`, and `items`; the hub renders it as a card on `/faq/`
   and generates `/faq/<slug>/` plus active `/faq/<topic>/` filter pages automatically.
4. Preserve language routes, stable slugs, canonical/hreflang relationships
   and shared components. Do not hardcode product facts or translated Q&A
   into layouts to bypass the content system.

## Deployment

- **Server:** Hetzner VPS
- **Panel:** CyberPanel
- **Path:** `/home/kssmi.com/public_html`
- **Auto-deploy:** Push to `main` or manual dispatch starts `.github/workflows/deploy.yml`:
  sealed build artifact → production deployment and verification → release
  evidence and enforced final signoff.
- **CI coverage:** `deploy.yml` builds with `npm run build`, so the `prebuild`
  gates (image variants, content, product localizations) block a release.
  `.github/workflows/php-ci.yml` also runs the content, image, media, SEO and
  localization regression suites in `tests/` for pull requests and pushes to
  `main`; `browser-smoke.yml` is the pull-request build check.
- A successful build is not proof of a successful production release. Match
  the commit SHA to its run and final signoff. Read-only status checks must
  not dispatch/rerun workflows or execute production smoke tests.
- Deployment details and recovery policy live in `docs/permission-policy.md`,
  `docs/promotion-policy.md`, `docs/deploy-fs-safety.md`,
  `docs/runtime-identity.md`, `docs/release-evidence.md` and
  `docs/rollback-drill.md`. Historical server backups are not live evidence.

### Production Routing Precedence (OpenLiteSpeed `vhost.conf` + Cloudflare Cache)

- On production VPS (`5.78.127.6`), OpenLiteSpeed `/usr/local/lsws/conf/vhosts/kssmi.com/vhost.conf` rewrite rules take precedence over `public/.htaccess`.
- Any addition or change to root-level rewrite/redirect rules (such as `llms-*.txt` or new top-level sections) MUST be applied to BOTH `public/.htaccess` AND server `vhost.conf` (backup first, then `/usr/local/lsws/bin/lswsctrl restart`), followed by purging the affected URL(s) in Cloudflare cache if previously cached.
- After `Deploy KSSMI Site` succeeds, run post-deploy live verification (`sync-blog-seo.mjs --live-only` / `sync-faq-seo.mjs --live-only`) against `https://kssmi.com` to confirm real HTTP status, 301 targets, JSON-LD, sitemaps, and `llms-*.txt`.

### Admin credentials (KS-05) (CRITICAL)
- The admin password hash, reset tokens and credential generation live only
  in `/home/kssmi.com` (`.email_logs_password`, `.email_reset_tokens.json`,
  `.admin_credential_generation`), each `0600` with a `<file>.lock` beside it.
  A release holds exact links to them, and its root is `0551`.
- In PHP, write or lock a credential only through `kssmi_admin_atomic_write()`
  and `kssmi_admin_file_lock()`, which resolve the link first
  (`kssmi_admin_storage_path()`). Never `rename()` onto a credential path or
  create files in the release root.
- Sessions and reset tokens are bound to the random credential generation; a
  password change or reset writes a new one. There is no integer version.
- `deploy-release.sh` records its rollback target before it changes anything,
  then freezes the outgoing release root, checks it and migrates the
  generation (`prepare_admin_credential_transition`). Rollback never writes a
  credential. Never run credential functions or these steps as root.
- After an admin password change, update the `SMOKE_ADMIN_PASSWORD` secret at
  once: the deployment smoke logs in with it. Manual recovery when a
  deployment stops is in `docs/permission-policy.md` and needs an explicit
  decision.
- Tests: `npm run test:permissions`, `npm run test:credential-persistence`,
  `npm run test:deploy-credential-transition`. Shell deployment/permission
  tests require a suitable Linux environment; inspect each test's runtime
  requirements rather than treating all PHP tests as Linux-only.

### Short-links sign-in and reset (KS-03) (CRITICAL)
- `/short-links` and `/api/short-links-reset.php` are outside Cloudflare
  Access by design. An anonymous caller must get the same answer whether or
  not an address has an account: one sign-in error ("Invalid email or
  password."), a dummy bcrypt check for unknown addresses, and every reset
  request answered `{"ok":true}` before the address is examined
  (`kssmi_short_links_finish_response()`). Budget, token and SMTP failures go
  to `error_log` only.
- Budgets live in `private/short-links-tool.php`. Sign-in: 30/15 min per IP,
  and per submitted address (no IP in the identity) 10/15 min and 40/day. A
  browser with a device cookie for the account (`__Secure-kssmi_sl_device`,
  HMAC keyed by the account's bcrypt hash, 30 days, `Path=/short-links`) uses
  its own 10/15 min instead, so a flood cannot lock a colleague out of a known
  device. Reset: 10/h per IP; 3/h and 6/day per address; 20/h and 50/day for
  all reset mail (it shares the sales@ Gmail quota with inquiries).
- A colleague throttled on a new device uses "Forgot password?": completing
  the reset marks that browser as known. Budgets expire on their own.
- Tests: `npm run test:short-links-auth`, `npm run test:short-links-http`.

## Layout Width Standards (CRITICAL — DO NOT DEVIATE)

All pages and components use a unified responsive width system:

| Context | Pattern |
|---------|---------|
| **Main content** (product, blog, landing, listing) | `w-[95%] lg:w-[92%] 2xl:w-[87%] max-w-[1860px] mx-auto px-4` |
| **Header / Footer** | `w-full max-w-[1860px] mx-auto px-4 sm:px-6 lg:px-8` |
| **Technical specs** | `w-[95%] lg:w-[90%] 2xl:w-[84%] max-w-[1660px] mx-auto px-4 lg:px-0` |
| **Narrow forms** (quote, 404) | `w-[95%] lg:w-[92%] 2xl:w-[87%] max-w-[1240px] mx-auto px-4` |
| **Very narrow** (thank-you, blog detail) | `w-[95%] lg:w-[90%] max-w-[820px] mx-auto` |
| **Full-width sections** | `w-full` on `<section>`, inner uses main pattern |

### Forbidden values
- **Never** `max-w-[1920px]` → use `1860px`
- **Never** `max-w-[1800px]` → use `1860px`
- **Never** `w-[94%]` → use `95%`
- **Never** `100vw` or `w-screen` or width ≥ 99%
- `<html>` has `overflow-x: hidden` — do not override

### Section wrapper template
```html
<section class="w-full py-12 lg:py-20 bg-white">
  <div class="w-[95%] lg:w-[92%] 2xl:w-[87%] max-w-[1860px] mx-auto">
    <!-- content -->
  </div>
</section>
```

## Critical Rules

1. **Images MUST use** `/media/...` paths (not relative paths)
2. **Never hardcode** product data in layout files or translations
3. **Product-specific content** belongs in markdown files only
4. **All products need** 17 language versions for full coverage
5. **Run validate** before committing to catch YAML errors
6. **Layout widths** MUST follow the unified standards above — never use old patterns
7. **Icons and text**: use the existing SVG icon system rather than emoji icons;
   check meaningful text contrast against its actual background (at least 4.5:1).
8. **GTM and consent**: preserve the current delayed GTM loading and Consent Mode
   initialization in `Layout.astro`; do not move third-party analytics ahead
   of its consent defaults or replace the current interaction/timer policy.

跑 Rank、换季选款、区域排序、只排太阳镜及新品增量分析使用 [product-seasonal-ranking](../.agent/SKILLS/product-seasonal-ranking/SKILL.md)。只分析时不写入、不构建。

### Directory URL contract
Use `src/utils/pagePath.js` for generated page paths, including search results and client-side product recommendations. Store bare slugs. Keep file paths unchanged. English product pages use `/product/<slug>/` and translations use `/<lang>/product/<slug>/`. Run `node --test tests/catalog-urls.test.mjs` and `npm run build` for new product releases. Final artifact checks compare search, AI lists, sitemaps, rendered links and canonical URLs. Fix the generator if a check fails.
