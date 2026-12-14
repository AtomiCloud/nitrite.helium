#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT_DIR}"

unset LANDSCAPE
export NITRITE_AUTH__TOKEN_ENDPOINT="http://127.0.0.1:1/oidc/token"
export NITRITE_AUTH__CLIENT_ID="fake-client"
export NITRITE_AUTH__CLIENT_SECRET="fake-secret"

echo "🧪 Running offline verification with fake providers..."
./scripts/ci/test.sh unit

echo "✅ Offline verification complete, report in reports/unit"
