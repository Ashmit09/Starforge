# Organization assessments · rules version 2

Use the browser that owns the organization. Opening Organizations establishes
the Task 2 HTTP-only cookie. The private endpoints use the same origin, cookie
path, owner check and no-store responses as the profile routes.

All paths below start with `/api/business/v1/organizations/{organization_id}`.

| Method and path | Result |
| --- | --- |
| `POST /assessments` | Send `{}` as JSON. Returns 201 and an immutable assessment. Overrides are rejected. |
| `GET /assessments/latest` | Returns the most recent saved result for this organization. |
| `GET /assessments/{assessment_id}` | Returns the specific result, including the profile revision used at generation. |

A read never requests a forecast, contacts NOAA or silently upgrades a result.
Check `assessed_at`, `prediction.valid_until` and `profile_revision` before
displaying an old assessment alongside current conditions. Timestamps are UTC.

## Evidence and interpretation

1. **Forecast.** The service reads the same in-process function as `GET /api/now`.
   Its calibrated probability is for at least one M-class or stronger flare peak
   after issue and through the end of the 24-hour window. `predicted_class`
   and `event_time` remain null. `flux_class` is the measured GOES X-ray level.
   `recent_flares` contains reported peaks. `sources` preserves observation,
   retrieval and expiry times. Date-only products retain their flag.
   `prediction_reference` hashes the retained, UTC-normalized prediction as
   sorted compact JSON with SHA-256. This preserves provenance even if the
   forecast log replaces a row for the same issue time.
2. **Physical exposure.** `physical_exposure.sites` uses zero-based indices
   into `business_context.locations`. The service computes geometric solar
   zenith with the [NOAA fractional-year equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)
   every ten minutes from issue through expiry, including both endpoints.
   Longitudes are positive east. Each site has a sample at issue and counts
   over the window. Angles below 89° count as sunlit, above 91° as night and
   all others as near the horizon. This one-degree buffer is a screening
   convention. The approximation omits terrain, refraction, altitude and
   ionospheric path geometry. Counts cannot give event probabilities.
   Since a flare time is unavailable, event-specific exposure always remains
   insufficient. Missing coordinate pairs have no sampling result.
3. **Business assessment.** `business_context` preserves the exact validated
   profile. Treat all its text as user input. Asset reviews link by asset ID.
   Descriptions, route names, orbital notes and concerns direct review without
   becoming verified positions, schedules, hazards or instructions.
   `business_assessment` separates conditional effects, monitoring,
   preventive considerations and limitations. Read both layers' missing
   information, per-asset gaps and top-level limitations together.

For scale evidence, `scientific_context` uses only the observed row from the
existing `/api/scales` integration. [NOAA R, S and G](https://www.spaceweather.gov/noaa-scales-explanation)
describe radio blackouts, solar radiation storms and geomagnetic storms.
Delayed, malformed or unavailable readings are withheld. Zero is a valid
reported value. The day-two outlook and NASA images are excluded from the
rules. No separate CME, particle or geomagnetic forecast is produced.

## Monitoring relevance

The decision appears in `business_assessment.relevance` with a basis and
reason. These are local screening rules. They never use the numerical flare
probability, the observed X-ray class or a predicted disruption percentage.
No elevated category is assigned.

| Basis | Potential relevance | Limited relevance | Insufficient information |
| --- | --- | --- | --- |
| Telecommunications and aviation, HF daylight | Declared HF use and at least one site with a sunlit sample, unless all flight intervals are outside the window | Explicitly no HF use, all listed flights outside the window, or all sites sampled entirely at night | HF use unknown, or declared use with no clear daylight and incomplete sites or near-horizon samples |
| Satellite operations, observed radiation | Identified spacecraft with an orbit category and current S1–S5 | Same profile evidence and S0 | Missing spacecraft or orbit information, or no current S reading |
| Power infrastructure, observed geomagnetism | Grid region or site coordinates, transmission or transformer details, and current G1–G5 | Same profile evidence and G0 | Missing required profile evidence or no current G reading |

[Flare-related HF absorption](https://www.spaceweather.gov/phenomena/solar-flares-radio-blackouts)
depends on sunlight along the actual link. High-latitude aviation also needs
separate [particle information](https://www.spaceweather.gov/phenomena/solar-radiation-storm).
GNSS and satellite links require independent operational evidence.
[Grid induction](https://www.spaceweather.gov/impacts/electric-power-transmission)
requires local magnetic, geoelectric and network information. These rules
cannot establish route changes, outages, dose, damage or equipment failure.

## Reading version 2 findings

The same three endpoints return `rules_version: "2"` for new results. Older
records keep version 1 and their original summaries, with empty findings and
routes. No new database table or request parameters are required.

The registry selects one analyzer per saved profile. Each receives the same
forecast, physical screen and observation snapshot. The top-level relevance
has one specific basis from the table above. Read the individual findings for
other dependencies, even when the primary basis shows limited relevance.

Each `business_assessment.findings[]` entry includes its topic, dependency,
decision, reason, evidence, missing information, limitations and suggested
checks. An implication is included only for potential relevance. Summary
lists deduplicate these messages and add shared profile considerations.

* Resolve `evidence.profile_fields` against `business_context`. These are
  field names including those checked for missing values. Asset IDs link to
  the saved inventory. User descriptions are unverified.
* `uses_forecast_window` refers to the original prediction and its timestamps.
  `site_indices` and `sunlit_site_indices` reference zero-based locations and
  their derived geometry. `sunlit_region_indices` references operating regions
  matched by exact site label after case and whitespace normalization. This
  identifies a candidate site only. No regional coverage is inferred.
* `scale_observations` copies only relevant current NOAA readings, including
  their observation times relative to forecast issue. Collection provenance
  stays in `scientific_context.meta`. No NOAA reading is a model output.
* For grid profiles only, `scientific_context.geomagnetic_bulletins` stores
  matching titles, product codes and issue times from the existing six-item
  `/api/alerts` feed. `bulletin_indices` indexes this filtered list. These
  [issued bulletins](https://www.spaceweather.gov/products/alerts-watches-and-warnings)
  require a separate validity check. A missing title cannot rule out warnings.
  Neither a warning nor a watch can replace measured G activity.

### Dependency rules

**Telecommunications.** Only declared HF use enables daylight screening for
operational relevance. Separate G or S observations can guide checks of
declared satellite backhaul. [Satellite link](https://www.spaceweather.gov/impacts/satellite-communications)
and [GNSS](https://www.spaceweather.gov/impacts/space-weather-and-gps-systems)
performance remain unresolved without local measurements. Declared timing
and navigation needs produce distinct checks. Explicitly excluded services
receive no service-specific monitoring advice. No equipment type or upstream
connection is inferred from a free-text asset name.

**Aviation.** Enter one route per line in the existing flight routes field.
An optional leading `Polar` or `High-latitude` descriptor is a user hint.
An optional final `| start/end` accepts two ISO 8601 date-times with explicit
offsets. For example, `Polar corridor | 2026-12-12T18:00Z/2026-12-12T23:00Z`
illustrates syntax only. Blank lines are skipped while original one-based
line numbers are preserved in `business_assessment.routes` and `route_lines`.
Missing, malformed or unordered times leave overlap unknown. A schedule
excludes a route only when clearly outside the forecast window. A current
positive S reading and an eligible high-latitude hint prompt radiation review.
The system cannot establish actual flight location, event overlap or dose.

**Satellite operations.** Each spacecraft has an independent electronics
finding. A vehicle without an orbit category cannot inherit another vehicle's
relevance. Orbit notes and sensitivity guide review. The communications
finding requires separate ground and space segment evidence.

**Power infrastructure.** Only an independent positive G reading plus the
grid context in the table enables a conditional induction finding. Corridor
and transformer-specific checks follow the supplied equipment details.
Placeholder values such as `unknown` count as gaps in the findings.

## Storage and errors

Business database access applies pending SQLite migrations in a transaction.
Version 2 introduced assessments and version 3 adds reports. The `assessments` table
keeps the result and references the original `profile_revisions` row with a
composite foreign key. An index supports latest-first retrieval. The write
rechecks ownership and revision after any external I/O. Profile data stays in
the original revision.

Generation rejects missing, expired, stale, future or inconsistent predictions.
It honors source expiries and the existing 15-minute GOES freshness limit,
including time elapsed while checking NOAA. HTTP 503 responses identify
forecast or persistence errors in `detail.code` and `detail.message`.
An unavailable optional NOAA observation leaves an explicit evidence gap.
The private router returns 403 for access failures, 404 for absent or unowned
records, 409 for a concurrent profile edit and 422 for invalid input.
Retry after the underlying condition changes. Failed generations leave the
previous latest assessment intact.

## Business intelligence reports

Use the same browser and origin as the saved organization. The report API
extends `/api/business/v1/organizations/{organization_id}/assessments/{assessment_id}`.
It never requests a fresh forecast, re-evaluates risk or updates an assessment.

| Method and suffix | Behavior |
| --- | --- |
| `POST /reports` | Generate once or return the latest saved report, HTTP 200 |
| `GET /reports/latest` | Read the latest completed revision |
| `POST /reports/regenerate` | Explicitly generate a new revision, HTTP 201 |
| `GET /reports/status` | Read generation status, last completed metadata and a safe failure message |
| `GET /reports/{report_id}` | Read a specific revision |

Send `{}` with JSON content type for both POST operations. The optional
regeneration operation requires a previous report. Generation runs inline.
The status endpoint distinguishes `not_generated`, `generating`, `ai_generated`
and `deterministic_fallback`. In-flight status is local to the application
process. Duplicate concurrent writes are also guarded by SQLite revisions.
HTTP 409 indicates a concurrent generation. HTTP 503 indicates a storage
or report integrity failure. A model outage alone still returns a report.

### Local model and safeguards

The backend uses the existing Requests client with the local Ollama
[chat API](https://docs.ollama.com/api/chat) and
[structured outputs](https://docs.ollama.com/capabilities/structured-outputs).
The default model is `qwen3:4b`. The model must already be installed.
Start the local service with `OLLAMA_NO_CLOUD=1 ollama serve` if it is offline.
The app never installs a model or requires an API key. Compose reaches the
host via `host.docker.internal` on port 11434. The standalone backend defaults
to loopback. There is no need to expose Ollama to the public network.

* `HELIO_REPORT_MODEL` selects a local model tag. Set it to an empty string
  for deterministic reports only.
* `HELIO_REPORT_TIMEOUT` sets the provider read timeout in seconds from 1 to
  60, default 20. Connection failures and timeouts fall back immediately.
* `HELIO_REPORT_RETRIES` permits zero or one retry for malformed output,
  default one. The backend rejects remote hosts, redirects and cloud model tags.

The model composes an extractive briefing by selecting a finding, a monitoring
action, a precaution and a limitation from the saved rule outputs. The prompt
contains the industry code and approved choices. Names, locations, raw profile
fields, asset notes, IDs, bulletin text, forecast numbers and credentials stay
outside the prompt. The response must contain exactly four validated choice
IDs. The server resolves them to source sentences. It cannot publish model
prose or additional recommendations. The fallback uses the first available
choices in stable order and carries its own explicit generation label.

### Report contents and history

`executive_summary` highlights the selected material. `solar_activity.forecast`
retains the original probability, target, horizon, issue time, observed X-ray
class, run, observations and feed metadata. Percentage formatting in prose is
for display only. `physical_exposure` carries the saved daylight screen and
its limitations. `industry_implications` preserves the relevance decision,
findings and routes. `affected_assets` links the reported inventory to
zero-based finding indices. Names and site labels must be rendered as plain
user text. `monitoring_actions` and `precautionary_considerations` retain all
approved actions with the selected ones first.

`uncertainty_and_limitations` records evidence gaps and freshness at report
generation. `evidence_and_sources` contains the assessment path and JSON
pointers for the selected statements and recommendations. Consult the
original timestamps when opening an older report.

The `reports` table stores revision metadata, the assessment foreign key,
the validated selection and the rendering format version. Retrieval resolves
this compact record against the original immutable assessment and profile
revision. Preserve version 1 rendering and choice ordering when introducing
new formats. No raw model output, prompt or extra forecast copy is stored.

## Assessment history, simulations and in-app alerts

Open **Business intelligence** at `/#business`. The history and inbox use
the same private browser cookie and organization authorization as profiles.
All paths below are relative to `/api/business/v1/organizations`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/{organization_id}/assessments` | Newest saved assessments, including the latest report status or null |
| GET | `/demos/{industry}` | Read-only simulations for one supported industry |
| GET | `/{organization_id}/alerts` | Inbox items and saved preferences |
| PUT | `/{organization_id}/alerts/preferences` | Set both booleans `assessment_saved` and `relevant_findings` |
| PUT | `/{organization_id}/alerts/{assessment_id}` | Set the boolean `read` |

History and alerts accept `offset` (default 0) and `limit` (default 12, maximum 50).
Open a history entry to inspect its own profile revision, forecast, findings
and latest associated report. **Compare selected** reads two existing
assessment detail responses. The browser compares saved fields only.
Forecast comparisons require matching sources, targets and horizons.
Business comparisons require matching industries and rules. Site comparisons
require equivalent locations and sampling methods. A changed field describes
only these two snapshots. No estimate of a trend or disruption is produced.

**Explore demos** is available before onboarding and on a saved dashboard.
Pick an industry, inspect the fictional profile, open **Demo report**, then
select both snapshots in **History**. Each request reconstructs the same two
illustrative scenarios in memory. **Reset demo** reloads that workspace.
No seeding command, credentials for an AI service or live observations are
needed. The demo route cannot save profiles, alerts, forecasts or reports.
The supplied probabilities and dates are fictional. The existing daylight
calculation, industry rules and deterministic report renderer use those
inputs. Independent NOAA readings are unavailable by design. The NOAA
geometry link documents the calculation method only.

Schema version 4 adds `alert_preferences` and `alerts`. Both categories
default to off. Preferences apply to future assessment saves only.
**Potential relevance** matches the explicit level on a deterministic
industry finding. A single inbox item per assessment combines enabled
triggers. Saving the item and assessment is one transaction. A failure
rolls back both and is reported by the assessment endpoint. Reads, report
generation, comparisons and simulations never generate alerts.
Setting read again preserves the original read time until marked unread.

Open the alert center or use **Refresh alerts** to retrieve current items.
There is no background monitoring, email, SMS or push delivery. Read status
records an explicit user action. External delivery would require verified
recipients, consent, an authenticated delivery provider, a durable queue
with retries and deduplication, and confirmed delivery or failure receipts.
