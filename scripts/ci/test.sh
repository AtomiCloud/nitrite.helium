#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-}"
[[ ${MODE} != "unit" ]] && echo "❌ usage: $0 <unit>" >&2 && exit 2

CONFIG="bunfig.${MODE}.toml"
REPORT_DIR="reports/${MODE}"

echo "⬇️ Installing dependencies..."
bun install --frozen-lockfile

echo "🧪 Running ${MODE} tests with coverage..."
rm -rf "${REPORT_DIR}"

set +e
bun test --config="${CONFIG}" --coverage
test_status=$?
set -e

[[ ! -f ${REPORT_DIR}/lcov.info ]] && echo "❌ No coverage report found at ${REPORT_DIR}/lcov.info" >&2 && exit 1
echo "✅ Coverage report: ${REPORT_DIR}/lcov.info"

[[ ${test_status} -ne 0 ]] && echo "❌ ${MODE} tests failed (exit ${test_status})" >&2 && exit "${test_status}"
echo "✅ ${MODE} tests passed"
