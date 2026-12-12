#!/bin/zsh
set -eu
cd "${0:A:h}"
export HELIO_VERIFY_A9=1
set -o pipefail
./Start-HelioSentry.command 2>&1 | tee a9-verification.log
