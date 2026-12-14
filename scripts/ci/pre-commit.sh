#!/usr/bin/env bash

set -euo pipefail
bun i
pre-commit run --all
