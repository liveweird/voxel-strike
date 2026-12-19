#!/bin/sh
set -eu

# Explicit installs are how maintainers update a changed workspace lockfile.
if [ "${1:-}" = pnpm ] && [ "${2:-}" = install ]; then
  exec "$@"
fi

pnpm install --frozen-lockfile
exec "$@"
