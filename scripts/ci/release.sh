#!/usr/bin/env bash
set -euo pipefail

echo "🧹 Removing git hooks..."
rm -f .git/hooks/*
echo "✅ Git hooks removed"

echo "🚀 Running semantic release..."
sg release -i npm
echo "✅ Semantic release completed"
