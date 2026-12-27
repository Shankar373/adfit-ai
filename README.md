# AdFit AI — Ad-to-Landing-Page Fit Analyzer

AdFit AI is a portfolio prototype for conversion-rate optimization. It helps a marketer compare an advertisement and its destination page: paste ad copy or upload an ad image, enter a permitted website URL, optionally add a competitor, and obtain an alignment review with suggested copy improvements and A/B test ideas. It does not measure conversion lift, launch experiments or train AI models.

## Architecture and flow

`React/Next.js analysis form → POST /api/analyze (SSE) → safe HTML extraction → Groq analysis (text + optional vision) → validated report → local JSON or PostgreSQL → dashboard/report → PDF and contextual chat`

- Next.js App Router, React, TypeScript.
- Cheerio for bounded public HTML extraction. The optional local Playwright preview is for developer-controlled websites only; production uses bounded HTML extraction and does not promise browser screenshots or a complete rendered DOM.
- Groq SDK for text and optional image analysis. Supported models are selected server-side through environment variables. Report fields are validated; the overall fit estimate is the rounded mean of the eight category scores, and the summary uses that same score. Priority is calculated from impact, confidence and effort (not a true RICE metric, since reach is not measured).
- Prisma/PostgreSQL for persistent deployment; a local JSON file supports local prototypes only. Random HttpOnly guest sessions isolate reports, chat and exports. This is not account authentication or a multi-device login system. Old guest reports are not automatically claimed by new sessions.
- PDF generated with pdf-lib. A/B plans are suggestions only.

## Local setup

Prerequisites: Node.js 20.9+ (prefer a currently supported LTS), npm, optional PostgreSQL.

```sh
npm ci
cp .env.example .env
npx prisma generate
npm run dev
```

Open http://localhost:3000. In `.env`, configure `ADFIT_ALLOWED_HOSTS` as an explicit comma-separated list of websites you own or trust and are permitted to fetch. The default is example.com. Only HTTPS is accepted. For local browser preview, opt in with `ADFIT_ENABLE_LOCAL_BROWSER=true` and run `npx playwright install chromium`. The production scraper does not run untrusted website JavaScript. Redirects must stay on configured hosts and HTML requests are size/time bounded.

Set a valid `GROQ_API_KEY` for live text/vision inference. Without it the app creates a **labeled deterministic demo**, not a live AI result. Choose Load synthetic offline sample on the Analyze screen to test all core screens without fetching a website. Demo scores are illustrative. Check the provider's [supported models](https://console.groq.com/docs/models) and account permissions. No real credential belongs in Git.

For PostgreSQL, set `DATABASE_URL` and use a fresh development database:

```sh
npx prisma db push
npx prisma generate
```

Do not run schema changes against a production database without a backup and migration review. The existing schema is unchanged by the guest isolation update.

## Verification

```sh
npm test
npx tsc --noEmit
npm run build
npm start
```

Tests use disposable local storage and synthetic data. They exercise save/read/delete/duplicate, separate sessions, URL restrictions, model-output validation, demo labeling, report API streaming and export. A production build or mock test alone does not prove real Groq access or cloud database availability.

## Deployment

Set `DATABASE_URL` for persistent reports on Vercel. Set `ADFIT_ALLOWED_HOSTS` to permitted public destinations; set the Groq key and supported model IDs only if live inference is desired. If running an internet-facing paid-key service, implement managed authentication and shared durable rate limiting, configure egress network controls, review data retention and add monitoring. The in-process request limiter is a prototype safeguard, not distributed abuse prevention. Public sharing, multi-device accounts, and real conversion experimentation are not implemented.

Keep `db.json`, captured screenshots and credentials private. Previously committed artifacts remain in Git history; review them separately before publishing or sharing that history.

## Project demo

Use a non-sensitive permitted site. Show the form, streaming progress, resulting report, history, report chat and PDF. Explain the difference between static HTML extraction and local browser rendering. Never present the labeled demo as live inference. For an interview, describe the actual contributions and tests you performed, and distinguish automated assistance.

### UI/UX refresh (27 December 2026)

The analysis form now validates required ad evidence and HTTPS URLs, displays inline image-upload errors, supports keyboard-accessible image selection and removal, and shows a character limit. Reports distinguish inaccessible or deleted reports from transient request failures and offer a retry. The dashboard and report header/tabs are more responsive, report links and icon actions are keyboard-accessible, and reduced-motion preferences are respected.

For a zero-cost walkthrough, leave `GROQ_API_KEY` unset, start with `npm start -- -H 127.0.0.1` after building, choose **Load synthetic offline sample**, run analysis and explain the three processing stages. Review the labeled illustrative report, export a PDF and demonstrate saved reports. This is an offline fixture, not live AI. A real analysis requires configured Groq access, an allowed live URL, and appropriate storage settings.

`scripts/smoke-demo.mjs` includes client-validation, mobile-width and report-isolation checks; run it with Playwright Chromium installed and the local app started. In this environment the production build, TypeScript, all 14 unit/integration tests and the production HTTP synthetic-analysis/report isolation checks passed. An actual headless Chromium browser smoke test also passed: missing-ad and HTTPS validations, invalid file handling, synthetic report flow, 390px mobile width without page overflow, assistant toggle, PDF download, separate-browser privacy, and saved dashboard. Desktop and mobile screenshots were visually inspected. No live provider call, remote deployment or main-branch push was performed in this refresh.
