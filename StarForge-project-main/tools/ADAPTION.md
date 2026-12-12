# NOAA bulletin quality experiment

This optional Python workflow runs separately from the forecast server. Use a local environment with Python 3.11+ and install `adaption==0.21.0` and `socksio`. Keep the API key outside the repository in ~/.config/heliosentry/adaption.key with permissions 600.

From the project root, save the HelioSentry /api/alerts JSON response to /tmp/alerts.json. Use a fresh directory per experiment.

    python tools/bulletin_quality.py prepare checkpoints/pilot --snapshot /tmp/alerts.json

Review source.jsonl. Only public NOAA product, issue time, original text and title belong here. The workflow merges identical product/time/message records. The same headline at different times remains distinct. Check the input against the NOAA archive before publishing. The local manifest records the input digest.

The following steps transmit data to Adaption. Run only for an approved dataset.

    python tools/bulletin_quality.py upload checkpoints/pilot
    python tools/bulletin_quality.py estimate checkpoints/pilot

After approving a credit budget, use `start checkpoints/pilot --max-credits N` with the same script. This starts a billable adaptation. The budget checks the latest estimate only. If a request times out, check the provider dashboard before retrying. Use `collect checkpoints/pilot` until evaluation finishes. Inspect review-only.jsonl against source.jsonl for changed numbers, units, cancellations, dates and unsupported effects. Do not serve generated notices. Rebuild the frontend to publish the summary in Research & sources.

The provider evaluates text quality. Forecast metrics come from the existing /api/skill test archive. This workflow does not retrain the solar model or establish an accuracy improvement.
