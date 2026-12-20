#!/bin/sh
# Run the 1d-5 baseline plus the two local video fixes without changing any checkout.
set -eu
cd "$(git rev-parse --show-toplevel)"
case "${1:-a2b}" in
  language|a2a|a2b-exchange|a2b|a2c) suite=${1:-a2b} ;;
  *) exit 2 ;;
esac
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git archive 036569ad7bdbdfdd7093797efb6cab6ccc95eb2a src package.json tsconfig.json > "$temp/source.tar"
tar -xf "$temp/source.tar" -C "$temp"
git show dba107f86a0f22cab46e572eece12ed615bd8cc5:src/db/desktop/projectExchange.ts > "$temp/src/db/desktop/projectExchange.ts"
git show dba107f86a0f22cab46e572eece12ed615bd8cc5:src/db/desktop/speakers.ts > "$temp/src/db/desktop/speakers.ts"
mkdir -p "$temp/scripts" "$temp/docs/execution/plans"
cp tests/fieldwork-probes/probe-1d6a2*.mjs "$temp/scripts/"
cp docs/execution/plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md "$temp/docs/execution/plans/"
ln -s "$PWD/node_modules" "$temp/node_modules"
cd "$temp"
if [ "$suite" = language ]; then
  "${JIEYU_PROBE_NODE:-node}" scripts/probe-1d6a2a-language.mjs
  exit 0
fi
JIEYU_A2B_JUMP=1 "${JIEYU_PROBE_NODE:-node}" node_modules/vitest/vitest.mjs run --config "scripts/probe-1d6$suite.vitest.mjs" --configLoader native
