# Business Impact Intelligence · Task 8 verification

12 December 2026 · HelioSentry · local Docker Compose deployment

## Executive summary

The local release passed the implemented workflows for four industries. The final image passed 195 backend tests and the frontend passed 83 tests. Eight complete Chrome runs exercised actual API calls, with four AI briefings and four provider-outage fallbacks. No business-table content changed on the user's deployment during verification. New test records were written only in isolated containers.

**Release decision** — PASS for the tested single-instance, browser-owned local workflow. **PARTIAL for an external production deployment.** No hosted environment, multi-user account system, sustained concurrency test or external alert service was verified. No independent penetration test or scientific field validation is claimed.

## Audit scope

Reviewed the repository tree, deployment files, original forecast code and assets, API routes, browser ownership, migrations, profile editor, four deterministic analyzers, exposure geometry, report prompts and renderer, dashboard, demonstrations, comparisons, alert settings, and tests. Used the supplied Tasks 2–7 requirements and the actual pre-integration tree at `779d0cd`. A separate Task 1 business audit was unavailable. The original application and prediction behavior were verified directly.

The application uses one forecast provider, the same deterministic industry registry for saved records and examples, and one versioned report renderer. The live forecast, immutable assessment and report have separate lifecycles. The dashboard remains at `/#business`. There is no new model, provider, forecast endpoint, database migration, external delivery mechanism or runtime dependency in Task 8.

## Integration findings and corrections

| Finding | Correction and verification |
| --- | --- |
| The history list extracted JSON fields directly, bypassing validation on detail reads. | A bounded query now retrieves versioned rows and report labels. The list and detail views share validation of the forecast digest, profile, site references, conditional effects and findings. Deliberately inconsistent test records were rejected. Existing rows are never rewritten. |
| A history serialization change returned a different UTC suffix. | Four timeline tests detected the difference. History now uses the same UTC formatting as the saved prediction. All four passed on rerun. |
| Ground lighting text suggested HF dependencies to unrelated organizations. | New assessments keep the generic ground-lighting explanation unless HF is declared. Satellite and power profiles no longer receive an HF dependency gap. Old snapshots remain as originally saved. |
| An R-scale observation timestamp could be mistaken for an event onset. | New monitoring text calls it an observation time. Missing aircraft category placeholders are treated as gaps. |
| A nominally current source could have inconsistent GOES or scale metadata. | New assessments require an issue-matched GOES observation, valid retrieval chronology and freshness. Inconsistent optional scale evidence is withheld and uncertainty retained. The original prediction API stays independent. |
| Report status polling read the assessment and model plan on every check. | One owner-scoped metadata query now handles polling. A regression test prevents full assessment reads in this path. Report retrieval and generation still validate the underlying assessment. |
| Opening a saved result could jump to another tab after a slow response. | Navigation now follows the user's selection immediately. Pending historical views withhold the previous document. Alert refresh is disabled during writes and errors remain visible. |
| Profile completion and history labels could mislead. | Missing-value text is identified as incomplete. History and comparison timestamps include seconds. |

## Scientific checks

The model target is at least one M-class or stronger flare peak in the 24 hours after issue. The raw probability and forecast window are preserved. The approximate percentage is labeled separately. GOES X-ray class is an observation. The engine supplies no exact future class or event time. A monitoring decision cannot be interpreted as the probability of an outage.

Reviewed the use of the [NOAA solar position equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) and the [sunlit HF mechanism](https://www.spaceweather.gov/phenomena/solar-flares-radio-blackouts). The geographic view plots declared site pairs with assessed sampling. The 10-minute interval and ±1° horizon margin are local screening conventions. A 24-hour interval has 145 samples including endpoints. Tests cover daylight, night, offsets, leap years, polar sites, invalid coordinates and missing pairs. Site lighting cannot establish an event time, aircraft position or radio path illumination.

The [NOAA R, S and G scales](https://www.spaceweather.gov/noaa-scales-explanation) have distinct meanings. The assessment uses observations, excludes the day-two outlook and withholds unavailable observations. The tested live scale response was R0/S0/G0. Positive, missing, invalid and delayed evidence branches were tested with controlled fixtures. No live severe event or operational consequence was observed or asserted.

| Industry | Browser workflow | Controlled evidence and missing-data checks |
| --- | --- | --- |
| Telecommunications | PASS · 1440 px · AI and fallback | HF declarations and site lighting, carrier dependencies, [GNSS timing](https://www.spaceweather.gov/impacts/space-weather-and-gps-systems), unknown services, no inferred cellular outage |
| Aviation | PASS · 390 px · AI and fallback | Route overlap, missing schedules, polar hints, HF and GNSS, independent positive S observation needed for the conditional particle finding, no automatic diversion |
| Satellite operations | PASS · 768 px · AI and fallback | Per-spacecraft orbit information, missing orbits, link evidence, independent S readings, no invented dose, damage or failure probability |
| Power infrastructure | PASS · 320 px · AI and fallback | Grid area, transmission and transformers, missing infrastructure, independent G observations, [local induction limitations](https://www.spaceweather.gov/impacts/electric-power-transmission), no GIC conclusion from flare class |

The qualitative levels describe monitoring relevance. Potential relevance requires evidence for the particular mechanism. Limited relevance requires an applicable limiting observation or exclusion. Insufficient information identifies missing evidence. Detailed conditions are in the [rules guide](README.md). No new CME, particle, storm, business-loss or disruption forecast was added.

## Prediction and report integrity

The original model, training, calibration, feature logic, horizon, threshold and classification code and tracked artifacts match `779d0cd`. The changes in the main API since that baseline register the private router and share the existing forecast callable. Checksums of the workspace and deployed image match.

| Artifact | SHA-256 |
| --- | --- |
| model.txt | 5f12ef6a0b723da4365fdcecc9a793157b5b0ccf6f11eae9c96ced403eadd851 |
| calibrator.joblib | e115911b70e695138c9726907078fd0b3afb0980fa93c7461311149bf0b1a9a4 |
| logreg.joblib | ab1db7414e60962b8f0ebfc5b9d77ee42c0ebf27baad90ede0676b63acadebde |
| meta.json | 25314677d92eb3b255623250b11d645c0dbec8213aa9cd388580f5f7bf7af946 |

The native cycle test executed the existing saved model. Four additional fixed-clock regressions compared the full `/api/now` response before and after profile, assessment, report, regeneration, history, alert and demo activity. Browser checks compared the issue time, expiry, probability, horizon, flux class and model run with the surrounding real API reads, and the entire saved forecast with the report. A forecast refresh can legitimately change a later live value.

Ollama with Qwen3 4B returned validated choices for each industry. A separate container pointed to an unreachable local provider returned `deterministic_fallback` with `provider_unavailable` for all four. These runs did not intercept responses. Tests using provider doubles covered malformed JSON, missing or extra fields, unapproved numeric or operational claims, retry limits, invalid envelopes, timeout, injection isolation, redaction, and idempotent or concurrent generation. Report wording is constrained to server-approved choices. Evidence references, original actions, report metadata and prior revisions are retained. No AI availability is required to inspect a saved assessment.

## Data, access and reliability

- SQLite schema 4 passed upgrade tests from earlier versions, rollback, relationship, revision and duplicate tests. The deployed database passed `PRAGMA quick_check` and had zero foreign-key violations. A read-only aggregate checksum of all six business tables matched before and after deployment and the final smoke test.
- Browser-bound ownership is enforced on profile, assessment, report, preference and alert operations. Functional tests verified missing cookies, wrong owners, wrong organization associations, rejected profile changes, same-origin restrictions, invalid values and safe error responses. Profile and report text is rendered as text. The local prompt excludes raw notes, names and credentials. No production credentials were required or printed.
- Two reproducible scenarios for each fictional organization are constructed in memory. Reset returned the same two records without persistence. Demo reports use deterministic fallback. Demo views retain a simulation banner, omit live controls and generate no profile, assessment or alert writes.
- Opt-in in-app alerts use saved assessment events and supported potential-relevance findings only. Both triggers produce one item for a given assessment. Read/unread changes, preference persistence, cross-organization denial and failure recovery passed. Offline save failure did not show success. No push, email, SMS, automatic control or continuous monitoring is provided.
- Two pages containing 13 assessments and 13 corresponding alerts returned IDs in the expected order without duplicates. For 20 sequential local HTTP reads per endpoint on this small QA dataset, medians were 4.30 ms for the first history page, 1.87 ms for the inbox, 1.51 ms for report status and 2.27 ms for the latest report. These figures do not predict hosted latency or throughput under load.

## Browser and build verification

Chrome 159 on macOS exercised home navigation, the multi-step editor, saved profile reloading and editing, all dashboard views, historical report retrieval, regeneration, comparison, demos, alerts and the existing forecast, explorer, impact, replay, performance, NOAA, method and research routes. Responsive checks covered 320–1440 CSS pixels including tablet and mobile emulation. All 13 selected axe-core 4.14.1 scans returned zero violations for WCAG 2.0/2.1 A and AA and best-practice tags. This is automated coverage only. Physical devices, other browser engines and a full assistive-technology audit remain untested.

The backend returns an expected 404 when a new profile has no saved assessment. The UI displayed the empty state. Failure-only browser tests deliberately returned 503 or blocked a request to verify retry and retention behavior. These were separate from the genuine end-to-end runs. No unexpected JavaScript errors were observed.

| Command or check | Result |
| --- | --- |
| `python -m pytest -p no:cacheprovider -q` in the built image with tests and test packages mounted | PASS · 195 tests, three upstream warnings from FastAPI telemetry, Starlette/httpx and SHAP |
| `node --test web/tests/*.test.mjs` | PASS · 83 tests |
| `cd web && npm run lint` | PASS with nine existing warnings in App, FieldNotes, Hero, scroll and Sun. No new business-module warning |
| Standalone type checking | NOT TESTED · no configured type-check command, tsconfig or installed tsc. Vite transpilation passed |
| `cd web && npm run build` | PASS · production build. The lazy business chunk measured 23.15 kB JS and 6.57 kB CSS compressed |
| `docker compose config --quiet` and `docker compose build heliosentry` | PASS |
| `git diff --check` | PASS |
| `HELIO_BIND=127.0.0.1:8000 docker compose up -d --no-build --wait --wait-timeout 75 heliosentry` | PASS · healthy, forecast context refreshed |
| Deployed Chrome smoke test | PASS · dashboard raw probability matched the live API, demo report and two history entries opened, real organization list stayed empty in the fresh browser |

### Repeatable full browser test

Run from the project directory. Use disposable containers without the user's data volume. The test creates organizations. It requires local Chrome and Playwright Core. QA used Playwright Core 1.66.0 installed in a temporary directory. Wait for a fresh forecast on each instance before running. The online instance requires the installed local model.

```sh
docker run --rm -d --name hs-biz8-online -p 127.0.0.1:8138:8000 -e HELIO_REPORT_OLLAMA_HOST=host.docker.internal heliosentry:latest
docker run --rm -d --name hs-biz8-offline -p 127.0.0.1:8139:8000 -e HELIO_REPORT_OLLAMA_HOST=127.0.0.1 heliosentry:latest
export NODE_PATH=/private/tmp/hs-business8/node_modules
node web/tools/business-qa.mjs http://127.0.0.1:8138 ai_generated
node web/tools/business-qa.mjs http://127.0.0.1:8139 deterministic_fallback
docker stop hs-biz8-online hs-biz8-offline
```

The two browser commands each passed four complete UI workflows. The QA browser packages are separate from the release. For a different host, set NODE_PATH to the test installation directory containing playwright-core.

## Production readiness checklist

| Requirement | Status | Verification boundary |
| --- | --- | --- |
| Existing application works | PASS | Local deployed app and route checks |
| Prediction engine unchanged | PASS | Git comparison, artifact hashes and native cycle |
| Organization onboarding | PASS | Four complete browser registrations per mode |
| Profile persistence | PASS | Reload, edit, revision and database tests |
| Deterministic assessments | PASS | Real forecast integration and controlled fixtures |
| Four industry analyzers | PASS | Supported and missing inputs |
| AI report generation | PASS | Local Qwen, all four industries |
| Deterministic fallback | PASS | Real provider outage and simulated error variants |
| Dashboard | PASS | Current and archived views |
| Geographic visualization | PASS | Supplied coordinates, missing sites, observed sample labels |
| History | PASS | Pagination and immutable references |
| Scientifically valid comparison | PASS | Matching definitions and explicit incompatibility checks within the documented scope |
| Four demo organizations | PASS | Chrome workflows and repeated retrieval |
| Demo labeling and isolation | PASS | Sticky disclosure, no writes, separate records |
| Supported alerts | PASS | In-app only |
| Organization-level security | PASS | Tested browser ownership and authorization boundaries |
| Responsive layouts | PASS | Chrome viewport emulation |
| Automated tests | PASS | 278 backend and frontend tests plus browser runs |
| Production build | PASS | Vite and Docker |

## Deployment requirements and residual limits

Keep the persistent Docker data volume and restrict access to its contents. Preserve the browser's same-origin cookie and use HTTPS outside localhost. Browser-profile possession grants access, and clearing the cookie removes the user's access. The current design does not supply named accounts, role-based sharing or account recovery. Keep the local Ollama service private. Configure its host as documented in the [business guide](README.md). In-flight generation status is process-local. Multi-worker deployments, authenticated external notification delivery, remote CI execution, backup restoration, hosted TLS, load and physical-device testing remain unverified. Review these separately before any public or multi-tenant rollout.
