#!/usr/bin/env bash
# Build and push one multi-arch image to ghcr. Usage: docker.sh [version]   (version = release tag, e.g. v1.2.3)
# Only the registry credential (GITHUB_TOKEN) is used: no other secret. The layer cache lives in the registry.
set -euo pipefail

# check for necessary env vars
[ "${DOMAIN:-}" = '' ] && echo "❌ 'DOMAIN' env var not set" && exit 1
[ "${GITHUB_REPO_REF:-}" = '' ] && echo "❌ 'GITHUB_REPO_REF' env var not set" && exit 1
[ "${GITHUB_SHA:-}" = '' ] && echo "❌ 'GITHUB_SHA' env var not set" && exit 1
[ "${GITHUB_BRANCH:-}" = '' ] && echo "❌ 'GITHUB_BRANCH' env var not set" && exit 1

[ "${CI_DOCKER_IMAGE:-}" = '' ] && echo "❌ 'CI_DOCKER_IMAGE' env var not set" && exit 1
[ "${CI_DOCKER_CONTEXT:-}" = '' ] && echo "❌ 'CI_DOCKER_CONTEXT' env var not set" && exit 1
[ "${CI_DOCKERFILE:-}" = '' ] && echo "❌ 'CI_DOCKERFILE' env var not set" && exit 1
[ "${CI_DOCKER_PLATFORM:-}" = '' ] && echo "❌ 'CI_DOCKER_PLATFORM' env var not set" && exit 1

[ "${DOCKER_PASSWORD:-}" = '' ] && echo "❌ 'DOCKER_PASSWORD' env var not set" && exit 1
[ "${DOCKER_USER:-}" = '' ] && echo "❌ 'DOCKER_USER' env var not set" && exit 1

[ "${LATEST_BRANCH:-}" = '' ] && echo "❌ 'LATEST_BRANCH' env var not set" && exit 1

version="${1:-}"

onExit() {
  rc="$?"
  if [ "$rc" = '0' ]; then
    echo "✅ Successfully built and pushed images"
  else
    echo "❌ Failed to build and push images"
  fi
}

trap onExit EXIT

# Login to GitHub Registry
echo "🔐 Logging into docker registry..."
echo "${DOCKER_PASSWORD}" | docker login "${DOMAIN}" -u "${DOCKER_USER}" --password-stdin
echo "✅ Successfully logged into docker registry!"

echo "📝 Generating Image tags..."

# Obtain image
IMAGE_ID="${DOMAIN}/${GITHUB_REPO_REF}/${CI_DOCKER_IMAGE//[._-]*$//}"
IMAGE_ID=$(echo "${IMAGE_ID}" | tr '[:upper:]' '[:lower:]') # convert to lower case

# obtaining the version
SHA="$(echo "${GITHUB_SHA}" | head -c 6)"
BRANCH="${GITHUB_BRANCH//[._-]*$//}"
IMAGE_VERSION="${SHA}-${BRANCH}"

# Generate image references (unique: a tag build has branch == version)
tags=("${IMAGE_ID}:${IMAGE_VERSION}")
add_tag() {
  local t="$1" x
  for x in "${tags[@]}"; do [ "$x" = "$t" ] && return 0; done
  tags+=("$t")
}
add_tag "${IMAGE_ID}:${BRANCH}"
if [ "$BRANCH" = "$LATEST_BRANCH" ]; then
  echo "🔎 Detected branch is '${LATEST_BRANCH}', push 'latest' tag!"
  add_tag "${IMAGE_ID}:latest"
fi
[ "${version}" != '' ] && add_tag "${IMAGE_ID}:${version}"

# Layer cache in the registry (GITHUB_TOKEN only); a missing cache is not an error
CACHE_REF="${IMAGE_ID}:buildcache"

args=()
for t in "${tags[@]}"; do
  echo "  ✅ Image Ref: ${t}"
  args+=(-t "$t")
done

echo "🔨 Building Dockerfile..."
docker buildx build \
  "${CI_DOCKER_CONTEXT}" \
  -f "${CI_DOCKERFILE}" \
  --platform="${CI_DOCKER_PLATFORM}" \
  --cache-from "type=registry,ref=${CACHE_REF}" \
  --cache-to "type=registry,ref=${CACHE_REF},mode=max" \
  --push \
  "${args[@]}"
echo "✅ Pushed images!"
