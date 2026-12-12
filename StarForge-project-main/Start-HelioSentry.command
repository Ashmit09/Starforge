#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.rd/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
fail() {
  print -u2 -- "$1"
  if [[ ${HELIO_VERIFY_A9:-0} != 1 && -s web/public/HelioSentry.html ]]; then
    print -u2 "Opening the offline demo with recorded forecasts. Live updates are unavailable."
    open "$PWD/web/public/HelioSentry.html" || print -u2 "Open web/public/HelioSentry.html in your browser."
  fi
  if [[ -t 0 ]]; then
    read -r "?Press Return to close."
  fi
  exit 1
}
command -v docker >/dev/null || fail "Docker is missing. Install Rancher Desktop or Docker Desktop."
if ! engine_status=$(docker info 2>&1); then
  if [[ "${engine_status:l}" == *"permission denied"* || "${engine_status:l}" == *"operation not permitted"* ]]; then
    fail "Docker access was denied. Run this launcher from a Mac account with Docker access."
  fi
  print "Starting the container engine…"
  if [[ -d "/Applications/Rancher Desktop.app" ]]; then
    open -a "Rancher Desktop" || fail "Open Rancher Desktop and retry."
  else
    open -a Docker || fail "Open your Docker engine and retry."
  fi
  for attempt in {1..90}; do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
  docker info >/dev/null 2>&1 || fail "Docker is unavailable. Check that Rancher Desktop is running with the dockerd (moby) engine."
fi
docker compose version >/dev/null 2>&1 || fail "Docker Compose is unavailable."
# Keep our existing port across builds, even when Rancher has an SSH forward on it.
published=$(docker compose port heliosentry 8000 2>/dev/null || true)
port=${published##*:}
if [[ "$port" != <1-65535> ]]; then
  port=8000
  while lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; do
    (( port += 1 ))
    (( port <= 8099 )) || fail "No free port between 8000 and 8099."
  done
fi
export HELIO_BIND="127.0.0.1:$port"
print "Building HelioSentry. The first build needs internet access."
docker compose build heliosentry || fail "Build failed. The running service has not been replaced."
if [[ ${HELIO_VERIFY_A9:-0} == 1 ]]; then
  print "Testing the candidate image with a temporary database before deployment…"
  docker run --rm -e HELIO_NO_POLL=1 -v "$PWD/tests:/app/tests:ro" heliosentry:latest \
    sh -ec 'python -m pip install --disable-pip-version-check --no-cache-dir -q pytest==9.2.0 httpx==0.28.1 && python -m pytest -v -p no:cacheprovider --tb=short tests' \
    || fail "Tests could not pass. The running service has not been replaced."
fi
docker compose up -d --no-build heliosentry || fail "Startup failed. See the message above."
url="http://127.0.0.1:$port"
print "Waiting for the first forecast…"
for attempt in {1..90}; do
  if curl -fsS --max-time 3 "$url/api/now" 2>/dev/null | grep -q '"probability"' && curl -fsS --max-time 3 "$url/" 2>/dev/null | grep -q 'name="heliosentry-build" content="a9"'; then
    curl -fsS --max-time 5 "$url/api/health" || fail "Health endpoint failed."
    print ""
    print "A9 dashboard and API are responding. Confirm data freshness in the dashboard."
    print "HelioSentry is ready at $url. Run docker compose stop in this folder to stop it."
    open "$url"
    exit 0
  fi
  sleep 2
done
docker compose logs --tail=30 heliosentry
fail "No forecast yet. Check the logs above and retry $url."
