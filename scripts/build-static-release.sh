#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
  echo 'Usage: sh scripts/build-static-release.sh vMAJOR.MINOR.PATCH OUTPUT_DIRECTORY' >&2
  exit 64
fi

tag=$1
output=$2
if ! printf '%s\n' "$tag" | grep -Eq '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'; then
  echo 'Expected a semantic version tag.' >&2
  exit 1
fi

if [ "$(git cat-file -t "refs/tags/$tag")" != 'tag' ]; then
  echo 'Release tag must be annotated.' >&2
  exit 1
fi
# An independent verification build can explicitly bypass layer caches.
case ${VOXEL_STRIKE_RELEASE_NO_CACHE:-0} in
  0) set -- ;;
  1) set -- --no-cache ;;
  *) echo 'VOXEL_STRIKE_RELEASE_NO_CACHE must be 0 or 1.' >&2; exit 64 ;;
esac

revision=$(git rev-parse --verify "refs/tags/$tag^{commit}")
context=$(mktemp "${TMPDIR:-/tmp}/voxel-strike-release-context.XXXXXX")
trap 'rm -f -- "$context"' EXIT HUP INT TERM
git archive --format=tar "$revision" > "$context"

docker build "$@" \
  --target static-artifact \
  --build-arg RELEASE_VERSION="${tag#v}" \
  --build-arg SOURCE_DATE_EPOCH=0 \
  --build-arg SOURCE_REVISION="$revision" \
  --output "type=local,dest=$output" \
  - < "$context"
