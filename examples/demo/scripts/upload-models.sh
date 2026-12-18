#!/usr/bin/env bash
#
# Uploads the bucket that scripts/stage-models.sh built to R2, with rclone.
#
#   scripts/upload-models.sh <remote>:<bucket> [rclone flags ...]
#
# e.g. scripts/upload-models.sh r2:nitro-voice-models --dry-run
#
# Copies, never deletes: an object already in the bucket that isn't staged
# stays. Unchanged files are skipped by checksum, so a rerun is cheap. The
# catalog goes up last, so it never names a file that isn't there yet.

set -euo pipefail

dest="${1:?usage: $0 <remote>:<bucket> [rclone flags ...]}"
shift
here="$(cd "$(dirname "$0")/.." && pwd)"
src="$here/.r2-staging/bucket"

if [ ! -f "$src/catalog.json" ]; then
  echo "Nothing staged: run scripts/stage-models.sh first." >&2
  exit 1
fi

# The R2 token is scoped to one bucket, so rclone mustn't try to list or
# create buckets.
common=(--s3-no-check-bucket --checksum --transfers 4 "$@")

rclone copy "$src" "$dest" --exclude catalog.json --progress "${common[@]}"
rclone copy "$src/catalog.json" "$dest" --header-upload "Cache-Control: no-cache" "${common[@]}"

case " $* " in *" --dry-run "* | *" -n "*) exit 0 ;; esac

echo "Checking the bucket against the staged copy…" >&2
rclone check "$src" "$dest" --one-way --s3-no-check-bucket

# And what the app sees: the catalog over the public URL from .env (not
# printed, since it's kept out of the repo).
base="$(sed -n 's/^EXPO_PUBLIC_R2_BASE_URL=//p' "$here/.env" 2>/dev/null | tr -d "\"'" | sed 's:/*$::')"
if [ -n "$base" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' "$base/catalog.json" || true)"
  echo "catalog.json over the public URL: HTTP $code" >&2
  [ "$code" = 200 ] || exit 1
else
  echo "No EXPO_PUBLIC_R2_BASE_URL in .env, so the public URL wasn't checked." >&2
fi
