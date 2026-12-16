#!/usr/bin/env bash

set -euo pipefail
bun i
if ! pre-commit run --all; then
  # hooks that rewrite files fail the run: show exactly what they changed so it can be committed
  echo "❌ pre-commit failed. Changes the hooks made to the tree:" >&2
  git --no-pager diff >&2 || true
  exit 1
fi
