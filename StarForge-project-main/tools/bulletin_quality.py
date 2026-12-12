"""Optional offline NOAA text experiment. No imports from the forecast service."""
import argparse
import hashlib
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "web/src/pages/bulletinQuality.json"
SOURCE = "https://services.swpc.noaa.gov/products/alerts.json"


def write(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def prepare(data, folder):
    if data["meta"]["url"] != SOURCE or not data["items"]:
        raise ValueError("Expected a nonempty HelioSentry NOAA alerts snapshot")
    rows = {}
    for item in data["items"]:
        issued = item["issued"]
        if not datetime.fromisoformat(issued.replace("Z", "+00:00")).tzinfo:
            raise ValueError("Missing offset")
        product, title, text = (item[k] for k in ("product", "title", "message"))
        if not all(isinstance(s, str) and s.strip() for s in (product, title, text)):
            raise ValueError("Incomplete notice")
        context = json.dumps(dict(product=product, issued=issued, message=text), sort_keys=True)
        identity = hashlib.sha256(context.encode()).hexdigest()
        rows[identity] = dict(prompt=f"Summarize NOAA notice {product} issued {issued} for an operator.",
                              context=context, completion=title)
    body = "".join(json.dumps(row)+"\n" for row in rows.values())
    digest = hashlib.sha256(body.encode()).hexdigest()
    folder.mkdir(parents=True, exist_ok=True)
    if (folder / "state.json").exists():
        raise ValueError("Use a new output directory for another snapshot")
    (folder / "source.jsonl").write_text(body)
    return dict(source=SOURCE, sha256=digest, fetched=data["meta"].get("fetched_at"),
                original=len(data["items"]), unique=len(rows), status="not run")


def remote(client, action, state, folder, budget):
    source = folder / "source.jsonl"
    if hashlib.sha256(source.read_bytes()).hexdigest() != state["sha256"]:
        raise ValueError("Source changed")
    datasets = client.datasets
    if action == "upload":
        if "dataset" in state:
            raise ValueError("Already uploaded")
        state["dataset"] = datasets.upload_file(source).dataset_id
        state["status"] = "uploaded"
        return
    if action in ("estimate", "start"):
        if "run" in state:
            raise ValueError("A run already exists")
        config = dict(column_mapping=dict(prompt="prompt", context=["context"], completion="completion"),
                      recipe_specification=dict(recipes=dict(deduplication=False, prompt_rephrase=False)),
                      brand_controls=dict(length="concise", blueprint=(
                          "Use the supplied bulletin only. Preserve product, issue time, notice type, "
                          "thresholds, units and cancellations. Do not infer current validity or damage.")))
        quote = datasets.adapt(state["dataset"], estimate=True, **config)
        state["credits"] = quote.estimated_credits_consumed
        if action == "estimate":
            state["status"] = "estimated"
            return
        if not budget or not 0 <= state["credits"] <= budget:
            raise ValueError("Set a positive --max-credits covering the estimate")
        result = datasets.adapt(state["dataset"], estimate=False, **config)
        state.update(run=result.run_id, output=result.dataset_id, status="submitted")
        return
    output = state["output"]
    status = datasets.get_status(output).status
    state["status"] = status
    if status == "succeeded":
        evaluation = datasets.get_evaluation(output)
        if evaluation.dataset_id != output:
            raise ValueError("Wrong evaluation dataset")
        state["status"] = "evaluation " + str(evaluation.status)
        if evaluation.status == "succeeded" and evaluation.quality:
            quality = evaluation.quality
            scores = [quality.score_before, quality.score_after]
            if all(v is not None and 0 <= v <= 10 for v in scores):
                state["scores"] = scores
        datasets.download(output, file_format="jsonl").write_to_file(folder / "review-only.jsonl")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare","upload","estimate","start","collect"])
    parser.add_argument("folder", type=Path)
    parser.add_argument("--snapshot", type=Path)
    parser.add_argument("--max-credits", type=int)
    args = parser.parse_args()
    path = args.folder / "state.json"
    if args.action == "prepare":
        if not args.snapshot:
            parser.error("Provide --snapshot from /api/alerts")
        state = prepare(json.loads(args.snapshot.read_text()), args.folder)
    else:
        from adaption import Adaption
        state = json.loads(path.read_text())
        key = (Path.home()/".config/heliosentry/adaption.key").read_text().strip()
        client = Adaption(api_key=key, max_retries=0, timeout=45)
        remote(client, args.action, state, args.folder, args.max_credits)
    write(path, state)
    public = {k:state[k] for k in ("source","sha256","fetched","original","unique","status","scores") if k in state}
    write(REPORT, public)
    print(public, "Estimate:", state.get("credits"))


if __name__ == "__main__":
    main()
