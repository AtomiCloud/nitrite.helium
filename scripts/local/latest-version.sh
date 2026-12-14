#!/usr/bin/env bash
set -euo pipefail

KIND="${1:-}"
NAME="${2:-}"

[[ -z ${KIND} || -z ${NAME} ]] && echo "❌ usage: $0 <oci NAME OCI_REF | helm NAME REPO_NAME REPO_URL CHART_NAME>" >&2 && exit 2

if [[ ${KIND} == "oci" ]]; then
  OCI_REF="${3:-}"
  [[ -z ${OCI_REF} ]] && echo "❌ oci requires OCI_REF" >&2 && exit 2

  version="$(skopeo list-tags "docker://${OCI_REF}" | jq -r '.Tags[]' | grep -v "v0.0.0" | sort -V | tail -n 1)"
elif [[ ${KIND} == "helm" ]]; then
  REPO_NAME="${3:-}"
  REPO_URL="${4:-}"
  CHART_NAME="${5:-}"
  [[ -z ${REPO_NAME} || -z ${REPO_URL} || -z ${CHART_NAME} ]] && echo "❌ helm requires REPO_NAME REPO_URL CHART_NAME" >&2 && exit 2

  helm repo add "${REPO_NAME}" "${REPO_URL}" >/dev/null
  helm repo update >/dev/null
  version="$(helm search repo "${REPO_NAME}/${CHART_NAME}" --versions --max-col-width=0 | grep "${REPO_NAME}/${CHART_NAME}" | head -n 1 | awk '{print $2}')"
else
  echo "❌ unknown kind '${KIND}', expected 'oci' or 'helm'" >&2
  exit 2
fi

[[ -z ${version} ]] && echo "❌ no version found for '${NAME}'" >&2 && exit 1
echo "${NAME}: ${version}"
