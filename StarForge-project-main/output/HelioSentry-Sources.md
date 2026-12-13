# HelioSentry | Sources and verification notes

## Product evidence

The presentation uses the local [Starforge project](https://github.com/Ashmit09/Starforge). Paths below are relative to the project root. Browser captures show point-in-time views. The presentation does not refresh them.

| Slides | Evidence |
|---|---|
| 1–3, 13–14 | Journey Sun, aviation scenes and Earth artwork from web/public/sun-hero.webp, aviation.webp and impact/earth.webp. The four industry illustrations come from the project's Earth impact capture qa5.jpg. All are illustrations. |
| 4, 12 | Project Journey captures desktop-goes.jpg and desktop-0.jpg show the GOES trace and SHAP explanation. These earlier interface captures have their own timestamps. |
| 5–6 | heliosentry/config.py, feeds.py, observations.py, features.py, model.py, train.py, live.py and api.py document retrieval, processing, model combination, calibration and delivery. The 45 inputs use structured data. SDO imagery supports exploration. |
| 6–7 | Local Live forecast and Earth impact → NOAA scales. The 13 December 2026 forecast issued at 01:01 UTC displayed 8.3% for at least one M-or-stronger peak within 24 hours. GOES 4.40 × 10⁻⁷ W/m² corresponds to B4.4. The separate 01:03 UTC scales display read R0, S0 and G0, below the first thresholds. |
| 8 | artifacts/metrics.json, README.md, heliosentry/evaluate.py and metrics.py. The Performance and NOAA comparison pages present the project's retrospective evaluation. |
| 9–11 | Local Business Intelligence → simulations → Assessment and Demo report. See heliosentry/business/demos.py, assessment.py, rules.py, exposure.py and reports.py. The fictional organizations use an 18% simulated flare scenario. The telecom example shows Emberorbit Relay. This percentage says nothing about the probability of a service outage. |
| 11–12 | Local Journey, Live forecast, NOAA scales, Business Intelligence and telecom report captures. See heliosentry/explain.py for model attribution. SHAP contributions describe the model's response to inputs. They cannot prove physical causation. |
| 13 | Proposed experiments and pilots. The deck attributes no measured benefit to them. |

## Reading the evaluation on slide 8

Each outcome is 1 if a qualifying flare peaks in the following 24 hours and 0 otherwise. The Brier score averages (forecast probability − outcome)². The displayed reduction is 100 × (1 − model Brier score / reference Brier score), calculated before rounding.

- **Hourly comparison.** Training covered 1996–2021, with validation and calibration in 2022. The retrospective test covers 34,128 overlapping hourly windows from 1 January 2023 through 22 November 2026. Persistence predicts a repeat of the previous 24 hours' event status. Scores of 0.176480 and 0.234015 give 24.6% lower squared error. The reported 95% block-bootstrap interval is 20.5–28.5%. Binary alert skill was similar at the selected threshold (True Skill Statistic 0.385 versus 0.393). Two model generations were evaluated over the test period.
- **Daily comparison.** On 730 matched days in 2023–24, scores of 0.179871 and 0.203956 give 11.8% lower squared error relative to NOAA's archived M_24 field. Issue times differ and the project's observed outcome includes X-class peaks. This comparison cannot establish a general advantage over NOAA operational forecasting.

## Observations and scientific references

- [NOAA SWPC GOES X-ray flux](https://www.spaceweather.gov/products/goes-x-ray-flux) and [Solar Region Summary](https://services.swpc.noaa.gov/text/srs.txt) for observations and region data.
- [NOAA space-weather scales](https://www.spaceweather.gov/noaa-scales-explanation) and [official alerts, watches and warnings](https://www.spaceweather.gov/products/alerts-watches-and-warnings) for the distinct R, S and G effects and bulletin context.
- [Archived NOAA forecasts on Zenodo](https://doi.org/10.5281/zenodo.16620803), CC BY 4.0, for the project's daily comparison.
- [NASA Solar Dynamics Observatory](https://science.nasa.gov/mission/sdo/) and [Helioviewer API](https://api.helioviewer.org/docs/v2/) for the site's solar imagery service. The rendered Sun and globe are illustrations.
- [Bloomfield et al. (2012), Toward Reliable Benchmarking of Solar Flare Forecasting Methods](https://doi.org/10.1088/2041-8205/747/2/L41), for the interpretation of flare forecast skill.
- [Ke et al. (2017), LightGBM](https://papers.nips.cc/paper/6907-lightgbm-a-highly-efficient-gradient-boosting-decision-tree), [Niculescu-Mizil and Caruana (2005), Predicting Good Probabilities with Supervised Learning](https://doi.org/10.1145/1102351.1102430) and [Lundberg and Lee (2017), A Unified Approach to Interpreting Model Predictions](https://papers.nips.cc/paper/7062-a-unified-approach-to-interpreting-model-predictions) provide methodological background. The numerical results come from the project evaluation.
