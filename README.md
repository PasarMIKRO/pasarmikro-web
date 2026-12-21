# PasarMIKRO website

Astro 7 on Cloudflare Workers. Page content is Markdown in [`content/`](content/README.md), written by the team (with AI help) and checked by the build. Forms are sent to the PasarMIKRO CRM, protected by Cloudflare Turnstile, and open jobs come from the CRM. Design direction: [DESIGN.md](DESIGN.md).

## Deploy to Cloudflare

You need Node 24, a Cloudflare account, and `pasarmikro.id` added to that account as a zone. The site has no `workers.dev` address, so it is only reachable once the domain is attached (step 6).

### First deploy

1. **Log in to Cloudflare** from this folder: `npx wrangler login`.
2. **Turnstile** (the bot check on every form): the widget for `www.pasarmikro.id` and `pasarmikro.id` is in the Cloudflare dashboard under Turnstile. Its **site key** is `TURNSTILE_SITE_KEY` in `wrangler.jsonc` (already set); its **secret key** is a secret (step 4). Local development uses Cloudflare's always-pass test keys from `.dev.vars`.
3. **CRM** (where every form goes, and where jobs are written). `CRM_URL` in `wrangler.jsonc` is the CRM's public HTTPS address. The Worker refuses private addresses (`global_fetch_strictly_public`), and only `/api/public/website/*` has to be reachable from the internet. Make one long random secret, for example `openssl rand -hex 32`. Set it as `WEBSITE_FORM_SECRET` on the CRM server (in its `.env`, then restart the API) and as `CRM_FORM_SECRET` here (step 4). The two must match, or every form fails with "something went wrong".
4. **Secrets**: see the table below. Run each command and paste the value when asked.
5. **Deploy**: `npm run deploy` (builds, then uploads the Worker).
6. **Attach the domain**: Cloudflare dashboard → Workers & Pages → `pasarmikro-web` → Settings → Domains & Routes → Add → Custom domain → `www.pasarmikro.id`.
7. **Check**: open https://www.pasarmikro.id/contact/, send a test message with a topic other than Partnership, and see it under **Formulir Masuk → Umum** in the CRM. If it fails, `npx wrangler tail` shows the error (a 401 from the CRM means the two secrets differ).

### Secrets

Secrets live in Cloudflare, never in the repo. `npx wrangler secret list` shows which ones are set.

| Secret | Where to get it | Command |
|---|---|---|
| `TURNSTILE_SECRET` | Cloudflare dashboard → Turnstile → your widget → **Secret key** | `npx wrangler secret put TURNSTILE_SECRET` |
| `CRM_FORM_SECRET` | The CRM server's `WEBSITE_FORM_SECRET` (same value) | `npx wrangler secret put CRM_FORM_SECRET` |

Everything else (Turnstile site key, `CRM_URL`) is not secret and lives under `vars` in `wrangler.jsonc`. For local development they go in `.dev.vars` (see below). If you change the form secret, change it on the CRM and here together.

### Later deploys

`npm run deploy`. Content and code changes go live only when deployed. Secrets and the domain stay as they are.

## Editing content

Read [content/README.md](content/README.md): it explains every content type, the writing rules, images, and a prompt to give your AI assistant. Run `npm run check` before committing; it fails with the file and field when something breaks the rules.

## Local development

Requires Node 24 (`.nvmrc`).

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open http://localhost:4321. With `CRM_FORM_SECRET` empty, form submissions are printed in the terminal instead of sent, and the careers page shows no jobs unless `CRM_URL` points at a CRM (a local one works: `http://localhost:8080`). Restart `npm run dev` after adding a new content type or changing `src/content.config.ts`.

- `npm run check`: type check, content schemas and content writing rules
- `npm test`: unit tests
- `npm run build`: production build; `npx wrangler dev` then serves it locally

## How it is built

- Almost every page is generated at build time from `content/` and `src/`. A content change goes live when it is merged and deployed.
- Server-rendered at request time: the two form endpoints (`/api/contact`, `/api/apply`), the contact page, the careers pages (jobs from the CRM, cached 5 minutes; `/sitemap-careers.xml` lists them) and the EUDR page (its early-joiner offer switches off by itself after 13 November 2026).
- No database of its own. Each form is sent, signed, to the CRM (`src/lib/crm.ts`). There, Talangin, EUDR, embedded insurance and contact messages on the Partnership topic become leads. Job applications become applicants on the job, with the CV. Other contact topics wait in Formulir Masuk. If the CRM does not accept a submission, the visitor sees an error and is asked to email instead.
- Jobs are written in the CRM (Rekrutmen → Lowongan), in Bahasa Indonesia and English. Opening one there puts it on `/career/` within 5 minutes, and closing it takes it off.

## Languages

A page has one URL in every language. The reader's choice is kept in a `lang` cookie:

- The header switch swaps the page's text in place with a short fade (`src/scripts/lang-switch.ts`). The URL, scroll position, open menus and half-filled forms stay as they are.
- On every later page, the Worker (`src/worker.ts`, rules in `src/lib/lang-pref.ts`) answers the plain URL in that language.
- Each language is still built under its own prefix (`/id/faq/`). Search engines index those through hreflang and the sitemap, and a visitor who arrives on one sees the plain URL in the address bar.

The site's interface text (menus, buttons, form labels, page copy) lives in one JSON file per language in `src/i18n/`.

To add a language, for example Chinese (`zh`):

1. Copy `src/i18n/en.json` to `src/i18n/zh.json` and translate the values. Keep the keys. Set `langName` (the name in its own language, e.g. `中文`), `intl` (the date and number format, e.g. `zh-CN`) and `ogLocale` (for social previews, e.g. `zh_CN`).
2. Import it in `src/i18n/index.ts` and add it to `dicts`. Its pages are then served under `/zh/`, and it appears in the header switch and the sitemap.
3. Run `npm run check`. The type checker lists every place that still needs the new language: the short `en:`/`id:` fields in `content/`, the EUDR page (`src/components/eudr/`), and a few per-language texts in the pages.
4. Add Markdown content in a `zh/` folder for posts, FAQ, roles and life (see `content/README.md`).

The header switch shows one button per language. Past three or four languages it should become a dropdown.
