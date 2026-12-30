# Architecture

Syntropy is a local-first Android app. A Next.js UI is exported as static files and runs inside
a Capacitor 8 WebView. Training logic comes from OpenGym v1.3.8. Nutrition, AI features and the
UI are new. There is no server: data lives on the phone, and the only network traffic is the
Gemini API, called with the user's own key.

```
┌──────────────────────── Android (Capacitor 8) ────────────────────────┐
│  WebView: apps/app (Next.js static export)                            │
│   screens ── stores (Zustand) ── @syntropy/core   (training engine)   │
│      │            │          └── @syntropy/nutrition (food, targets)  │
│      │            └─ platform/storage ─ Filesystem JSON / photos      │
│      └─ @syntropy/ui (tokens, components, Motion)                     │
│   @syntropy/ai ── platform/http (CapacitorHttp) ──► Gemini API        │
│        └─ key from platform/secrets (Android Keystore)                │
│  Native: RemoteViews widgets ◄── SharedPreferences snapshot ── app    │
└───────────────────────────────────────────────────────────────────────┘
```

## Packages

| Package | What it owns | Origin |
| --- | --- | --- |
| `apps/app` | Screens, routes, stores, platform adapters, Android project | New |
| `apps/site` | Landing page (static) | New |
| `packages/ui` | Tokens, `sy` components, icons, motion presets | New, from `design/` |
| `packages/core` | Exercises (1,324), history and volume, workout and set model, progression, e1RM, recovery and fatigue, supersets, starter plans, CSV/Hevy import | OpenGym `frontend/src/lib` |
| `packages/ai` | Coach pipeline (payload allowlist, prompts, provider adapters, validator, repair round), coach client (apply engine, insights, demo provider); Gemini vision and parsing (phase 7) | OpenGym `api/coach/core`, `frontend/src/lib/coach*.js`; new |
| `packages/nutrition` | Indian food table (170 foods), matching, units, targets, energy balance, weight EMA | New |

Dependency direction: `app → ui, core, ai, nutrition`; `ai → core`; `core` depends on nothing.
Upstream JS keeps its own style and tests; `@syntropy/core` ships generated `.d.ts` files
(`pnpm --filter @syntropy/core build`) so TypeScript code gets types.

## Runtime

- **Static export.** `next build` writes `apps/app/out`, which Capacitor copies into the APK
  and serves from `https://localhost`. No server rendering, route handlers, server actions or
  middleware. Runtime ids travel in the query string (`/meal/review?id=…`).
- **Navigation.** App Router paths with `trailingSlash`. The Android back button maps to
  `router.back()`. Widgets and notifications deep-link through `@capacitor/app` `appUrlOpen`.
- **Fonts** are self-hosted by `next/font`, so the app renders offline.
- **Web builds.** The same app runs in a browser for development and as the public demo
  (seed data, AI in demo mode). Every platform adapter has a web fallback.

## Data

- **Training state** keeps OpenGym's single `S` document (`routines`, `week`, `dayPlan`,
  `workouts`, `bodyweight`, `exWeights`, `customEx`, settings …) so engine functions work
  unchanged. The in-progress workout (`S.active`) is part of it.
- **New domains** get their own stores and files: nutrition (foods, meals), water, goal,
  profile, coach (chat, proposals, check-ins). Shapes are in `docs/SCREENS.md`.
- **Persistence** goes through `platform/storage`: a JSON file per store in the app's private
  Filesystem directory on Android, IndexedDB on the web. OpenGym's localStorage approach is not
  used, because its ~5 MB quota would not survive a year of meal logs.
- **Photos** (meal scans, progress milestones) are files referenced by id, never inline in state.
- **Backup** is an export of every store (without secrets) to a JSON file through the share
  sheet, and an import that validates before replacing.

## AI

- **Key.** The user pastes a Gemini API key in AI settings. It goes to the Android Keystore
  (`@aparajita/capacitor-secure-storage`) and is read only at request time. It is never in
  state, logs, exports or the bundle.
- **Transport.** Requests go straight to `generativelanguage.googleapis.com` with the key in the
  `x-goog-api-key` header, through CapacitorHttp on Android (no CORS) and `fetch` on the web.
- **Meal scan.** Photo → resize to 1280 px JPEG → Gemini with a JSON schema → validate → match
  names to the local Indian food table so quantities scale by unit (pc, katori) → user reviews
  and edits → saved. Nothing is logged without confirmation.
- **Coach chat.** A streaming chat grounded in an allowlisted summary built on the phone
  (`lib/coachContext.ts`): today's meals and targets, water, readiness, recent sessions, weight trend.
  Replies may end with an `ACTIONS:` line; actions are validated (known food ids, bounded amounts)
  and run only when the user taps them. OpenGym's plan pipeline (payload allowlist, JSON schema,
  validator, repair round) is packaged in `@syntropy/ai` for the plan-design screens still to come.
- **Adaptive targets.** Code, not the model, changes calorie targets: weekly weight trend vs
  planned rate moves targets by a bounded step. The model explains the change and suggests
  training adjustments.
- **Limits.** Free-tier rate limits apply, so every AI feature has a timeout, one retry and a
  local daily cap. Model names are a setting because they change often. On the free tier Google
  may use prompts and images to improve its products; the AI settings screen says so.

## Decisions

| Decision | Why |
| --- | --- |
| Hard fork of OpenGym v1.3.8, engine only | The reskin replaces the whole view layer; upstream moves too fast to merge |
| Next.js static export inside Capacitor | Owner's choice; export keeps it offline-capable in the WebView |
| Motion for interaction, CSS for ambient loops | Springs and gestures where they matter, zero cost for background loops |
| CSS Modules + tokens, no Tailwind | Board values port 1:1 and stay readable |
| TypeScript 6.0 | TypeScript 7 has no JavaScript API yet, which Next.js type checking uses |
| Phone-only, no accounts, biometric lock | Personal app; passkeys need a server and do not work in a WebView origin |
| No third-party exercise media that isn't openly licensed (Syntropy draws its own figure) | ExerciseDB/Gym visual licence is unresolved (see `NOTICE.md`) |

## Risks

- **Gemini free tier:** rate limits, model renames, and data use for product improvement.
- **Indian food accuracy:** mixed thalis and hidden oil are hard; the unit-based food table and
  mandatory review keep estimates honest.
- **WebView performance:** many stacked `backdrop-filter` layers can be slow on low-end phones.
  Measure on a real device and fall back to flat translucent fills when needed.
- **App Router transitions:** exit animations across routes are limited; use Motion within
  screens and the View Transition API between them.
- **Widgets:** RemoteViews layouts are basic by nature (no custom fonts or blur), so they follow the
  design's colours and shapes rather than its glass.
- **Keystore:** the key is lost if the app is uninstalled; the user re-enters it.
- **AGPL:** every distributed build must point to its source.

## Formulas

- **BMR** (Mifflin-St Jeor): `10·kg + 6.25·cm − 5·age + 5` (men) or `− 161` (women).
- **Maintenance** = BMR × daily-life factor (1.35 sitting · 1.5 light · 1.6 on-feet · 1.75 physical) + average daily
  training (`2.5 MET above resting × kg × hours × sessions per week / 7`). Sessions are the plan for the first two weeks,
  then what was logged in the last four. Once 10+ full days and weigh-ins exist it is measured from them instead.
- **Targets**: maintenance + the planned rate of change × 7700 / 7 (cut 0.5/0.75/1 % of body weight a week, limited to
  500 kcal a day, or 750 at the faster pace), with 100 kcal more on training days taken from rest days. A cut is at most
  25 % of maintenance and never under 1,500 kcal (men) or 1,200 (women); under-18s and already lean people never go below
  BMR. Protein per kg of lean mass: 2.3 g in a deficit, 2.5 when lean, else 1.9. Fat 0.9 g/kg within 20–35 % of calories;
  carbs fill the rest. Water 2 L (men) or 1.75 L (women), plus 0.5 L per training hour.
- **Energy out today** = BMR + BMR × (factor − 1) + logged training (`2.5 MET above resting × kg × session hours`).
- **Whose data**: sample weigh-ins (no `t`) and sample meals (`createdAt: 0`) are ignored once there are real ones
  (`lib/bodyData.ts`).
- **Weight trend**: exponential moving average with α = 0.1 per day for the displayed weight. The kg-per-week rate is a
  line fitted through the raw weigh-ins (4+ over 7+ days), because the average lags.
- **Weekly check-in**: observed kg/week (3 weeks) vs the planned rate. If they differ by ≥ 0.2 kg/week, maintenance (and so
  the target) moves by `−diff × 7700 / 7`, rounded to 50 and capped at ±150 kcal.
- **Fatigue** (OpenGym): per-muscle stimulus from completed sets, 36-hour half-life, saturating curve; < 0.25 ready,
  ≤ 0.5 recovering, > 0.5 fatigued. **Readiness** = 100 − 42 × mean of the three most fatigued muscles.

### Evidence

"Read" says what was read: the abstract, the full text, or a search summary of the source.

| Number | Source | Read | Strength and limits |
| --- | --- | --- | --- |
| Resting energy | [Mifflin 1990](https://pubmed.ncbi.nlm.nih.gov/2305711/), [Frankenfield 2005](https://pubmed.ncbi.nlm.nih.gov/15883556/) | abstracts | Best of the common equations, but individuals can be more than 10 % off. Built from ages 19–78, so weak for teenagers |
| Daily-life factor | [Black 1996](https://pubmed.ncbi.nlm.nih.gov/8641250/), [Sinha 2021](https://pubmed.ncbi.nlm.nih.gov/33099580/), [FAO/WHO/UNU 2004](https://www.fao.org/4/y5686e/y5686e07.htm) | abstracts; FAO chapter 5 | Range is measured. Sinha is 19 men. Matching it to four choices is our judgement |
| Training energy | [2024 Compendium](https://pacompendium.com/conditioning-exercise/) codes 02054, 02048 | the table | Averages. [Careau 2021](https://pubmed.ncbi.nlm.nih.gov/34453886/): people on average keep only ~72 % of extra activity burn, which is not applied |
| Pace of a cut | [Helms 2014](https://pubmed.ncbi.nlm.nih.gov/24864135/), [Garthe 2011](https://pubmed.ncbi.nlm.nih.gov/21558571/) | abstracts | Fair. Garthe is 24 athletes; 0.7 % a week beat 1.0 % |
| 500 kcal limit | [Murphy & Koehler 2022](https://pubmed.ncbi.nlm.nih.gov/34623696/) | abstract | Good: meta-analysis, though the 500 is a regression estimate |
| 750 kcal limit, 1,500 / 1,200 kcal minimum | [AHA/ACC/TOS 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889/) | part of full text | Strong guideline, for overweight adults |
| 25 % limit, resting-energy floor | none | – | App safety choices; the same guideline allows a 30 % deficit |
| 7,700 kcal per kg | [Hall 2008](https://pubmed.ncbi.nlm.nih.gov/17848938/), [Hall 2011](https://pubmed.ncbi.nlm.nih.gov/21872751/) | abstract; part of full text | Fits people with over ~30 kg of fat. Loss slows over months, so end dates are estimates |
| Protein in a deficit | [Helms 2014](https://pubmed.ncbi.nlm.nih.gov/24092765/), [Refalo 2025](https://openrepository.aut.ac.nz/handle/10292/18694), [Longland 2016](https://pubmed.ncbi.nlm.nih.gov/26817506/) | abstracts; part of Refalo full text | Direction is solid; the exact grams are exploratory |
| Protein otherwise | [Morton 2018](https://pubmed.ncbi.nlm.nih.gov/28698222/) | abstract | Good: 49 trials, plateau near 1.6 g/kg |
| Fat | [Iraki 2019](https://pubmed.ncbi.nlm.nih.gov/31247944/), 20–35 % adult range (AMDR) | abstract; search summary | Weak: a wide range works |
| Pace of a gain | [Iraki 2019](https://pubmed.ncbi.nlm.nih.gov/31247944/), [Helms 2023](https://pubmed.ncbi.nlm.nih.gov/37914977/) | abstracts | Weak: narrative review and 17 lifters |
| Body fat from BMI | [Deurenberg 1991](https://pubmed.ncbi.nlm.nih.gov/2043597/), [1999](https://pubmed.ncbi.nlm.nih.gov/10375058/) | abstracts | Standard error 4.1 points; reads low for some Asian groups |
| Fat share of the change | [Heymsfield 2014](https://pubmed.ncbi.nlm.nih.gov/24447775/), [Garthe 2011b](https://pubmed.ncbi.nlm.nih.gov/21851204/) | abstracts | Weak: projection only |
| FFMI | [Kouri 1995](https://pubmed.ncbi.nlm.nih.gov/7496846/) | abstract | The formula is exact; the "limit" of 25 is preliminary |
| Measured maintenance | [Sanghvi 2015](https://pubmed.ncbi.nlm.nih.gov/26040640/) | abstract | The energy-balance principle is validated; our simpler version is not. Needs honest logging: [Lichtman 1992](https://pubmed.ncbi.nlm.nih.gov/1454084/) found 47 % under-reporting in one group |
| Water | EFSA 2010 ([doi](https://doi.org/10.2903/j.efsa.2010.1459)) | search summary | For temperate climates; heat needs more. The 0.5 L per hour is an app estimate |
| Check-in step, 0.2 kg tolerance, trend smoothing, recomposition deficit, 100 kcal day split | none | – | App choices, kept small and bounded |
| Longest next run (+10 % over the longest in 30 days) | [Frandsen 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110) | search summary | Fair: cohort of 5,205 runners, so a link and not proof of cause. Weekly totals did not predict injury, so the old weekly +10 % rule was removed |
| Race time forecast (Riegel, 1.06) | [Vickers & Vertosick 2016](https://link.springer.com/article/10.1186/s13102-016-0052-y) | search summary | Good up to a half marathon, too fast for the marathon, which the app does not predict |
| Running energy, 1 kcal per kg per km above resting | [Margaria 1963](https://pubmed.ncbi.nlm.nih.gov/13932993/), Mayhew 1977 (0.97) | search summary | Fair on flat ground at any pace; hills are not counted. Runners differ by about 20 % ([running cost review](https://link.springer.com/10.1186/s40798-015-0007-y), search summary) |
| Best single lift from a set | [Reynolds 2006](https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf), [Mayhew 2008](https://pubmed.ncbi.nlm.nih.gov/18714230/) | search summary | Good up to about 10 reps, worse above |
| Rest between sets, 90 s default | [Singer 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11349676/) | search summary | Small benefit over 60 s, none clear past 90 s, from 9 studies |
| Fatigue half-life, readiness | [MacDougall 1995](https://pubmed.ncbi.nlm.nih.gov/8563679/) | abstract | Weak: 6 men, muscle protein synthesis near baseline at 36 h. The score itself is not validated |

Removed: +40 g carbs the day after a heavy leg session.
[Henselmans 2022](https://pubmed.ncbi.nlm.nih.gov/35215506/) reviewed 49 studies and found little effect of carbs on
lifting for fed people, and the extra carbs were never added to the calorie target.

## Runs

`platform/gps.ts` gives positions. On Android `RunService` is a foreground service (type location) that starts only
from the run screen, keeps the GPS on with the screen off and buffers readings in memory; the page fetches them
through `RunPlugin`. Elsewhere it is a position watch that works while the app is open. `lib/run.ts` drops vague or
impossible readings. Routes are drawn without a map, so positions never leave the phone.

## Widgets and deep links

The app writes a small JSON snapshot (kcal, protein, water, next session) to SharedPreferences through a local
Capacitor plugin (`SyntropyWidgets`) after every change. Four `AppWidgetProvider`s render it with RemoteViews
(Today, Water, Scan plate, Quick add). Water and Quick add taps are handled by a `BroadcastReceiver` without opening
the app and queued; the app collects the queue after its stores have loaded and on every resume. Taps that open
the app use `syntropy://scan|food|plan` deep links, routed by `@capacitor/app`. RemoteViews was chosen over Jetpack
Glance to avoid a Kotlin/Compose toolchain for four simple layouts.

## Builds

- `pnpm --filter @syntropy/app build`: the Android app (sync with `npx cap sync android`).
- `NEXT_PUBLIC_SYNTROPY_DEMO=1`: the web demo — seeds sample data on first open, scans a sample plate and replies
  with scripted coach answers when no key is set, and exposes stores to the screenshot scripts.
- `NEXT_BASE_PATH`: sub-path hosting (GitHub Pages serves the site at `/syntropy/` and the demo at `/syntropy/demo/`).

## Tests

- Vitest: OpenGym engine (763), coach pipeline (241 + 71 node tests), nutrition (23), Gemini layer (16).
- Playwright (`apps/app/e2e`): onboarding, sample data, scan → review → log, Quick add parsing, water, a full
  workout, coach actions, and a crawl of every screen for runtime errors.
