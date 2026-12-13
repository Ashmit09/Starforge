# HelioSentry | Presentation outline

## 01  HelioSentry

Ask the audience to imagine a team that depends on long-range radio. What does a solar flare forecast tell them to check?

## 02  The problem

A solar flare can disrupt high-frequency radio on the sunlit side of Earth. A satellite anomaly or a grid disturbance requires different evidence.

## 03  Four operational dependencies

Separate the mechanisms. Radio absorption, navigation errors, particle exposure and grid currents call for different measurements.

## 04  Introducing HelioSentry

Start with an observed X-ray reading. Open the forecast, check Earth conditions and follow a dependency into a business assessment.

## 05  How the prediction works

The Python backend requests public NOAA feeds over HTTPS. It checks source timestamps, calculates the same features used in training and serves the calibrated result through FastAPI. NASA imagery supports visual exploration.

## 06  Reading the 24-hour forecast

At 01:01 UTC on 13 December, the displayed probability was 8.3%. B4.4 describes measured flux at issue. The forecast concerns a future M-class or stronger peak.

## 07  Earth Impact Center

Open a bulletin and check its issue time and validity. R, S and G describe different observed phenomena. The 3D globe illustrates the physical setting.

## 08  Historical validation

The model trained on 1996–2021 and used 2022 for validation and calibration. The 34,128 hourly windows overlap. The probability improvement over persistence had a 95% block-bootstrap interval of 20.5% to 28.5%. Binary alert skill was similar. Two model generations were evaluated on the test period. The NOAA comparison uses its daily M-class field and our M-or-stronger labels. Issue times differ.

## 09  Business Impact Intelligence

A fictional telecom operator depends on HF radio. All sampled sites were dark, but part of the signal path could still be sunlit. Check actual link quality before drawing conclusions.

## 10  Industry applications

All four simulations use the same fictional 18% flare scenario. The profile, available observations and operating times determine which follow-up questions matter.

## 11  Product walkthrough

Begin on Journey and open the live forecast. Check the NOAA scales. In Business Intelligence, choose the telecom simulation and open the demo report. Read the limitation aloud.

## 12  What makes the forecast useful

Open the SHAP explanation to see inputs that moved model scores up or down. These influences describe model behavior. They do not establish physical causation. The business rules separately identify gaps in the evidence.

## 13  Future opportunities

These are proposed next steps. A prospective evaluation would record forecasts before outcomes are known. Industry pilots could test whether the monitoring guidance helps operators.

## 14  Understanding the Sun. Preparing for its impact on Earth.

Return to the question about radio links. The forecast estimates flare activity, NOAA reports describe conditions and the operator checks local service evidence.
