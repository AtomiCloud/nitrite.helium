#!/usr/bin/env bash
# Lint and render the deploy chart for every landscape. Offline: no cluster, no registry, no unpublished dependency.
set -euo pipefail

cd ./infra/root_chart

echo "📦 Building chart dependencies (file:// only)..."
helm dependency build

for values in values.*.yaml; do
  landscape="${values#values.}"
  landscape="${landscape%.yaml}"
  echo "🔎 Linting ${landscape}..."
  helm lint . -f "${values}"
  echo "🧾 Templating ${landscape}..."
  helm template ci . -f "${values}" >/dev/null
done

echo "✅ Helm lint and template passed for every landscape"
