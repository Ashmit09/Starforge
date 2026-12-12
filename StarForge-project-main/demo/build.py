"""Build a standalone replay from the same records served by FastAPI."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
events = []
for path in sorted((root / 'artifacts/replay').glob('*-*.json')):
    e = json.loads(path.read_text())
    del e['flux']
    for h in e['hours']:
        h['drivers'] = [[d['direction'], d['text']] for d in h['drivers']]
    events.append(e)
events.sort(key=lambda e:e['start'])
template = Path(__file__).with_name('template.html').read_text()
src = root / 'web/src'
brief = (src / 'briefing.js').read_text().replace('export function ', 'function ')
template = (template.replace('/*BRIEF*/', brief)
            .replace('/*STYLE*/', (src / 'briefing.css').read_text())
            .replace('/*SUN*/', (src / 'solar.svg').read_text()))
(root / 'web/public/HelioSentry.html').write_text(
    template.replace('/*DATA*/',json.dumps(events).replace('<',r'\u003c')))
