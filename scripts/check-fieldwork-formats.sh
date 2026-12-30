#!/usr/bin/env bash
# Re-export synthetic fixtures with each revision's own driver code. Never open a user folder.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=$PWD
deps=${JIEYU_PREFLIGHT_MODULES:-$repo/node_modules}
test -x "$deps/.bin/vitest"
root=$(mktemp -d "${TMPDIR:-/tmp}/jieyu-format-check.XXXXXXXX")
trap 'rm -rf -- "$root"' EXIT
export JIEYU_MATRIX="$root"
check() (
  export JIEYU_REVISION=$1
  tree="$root/tree-$1"
  mkdir "$tree"
  git archive "$2" | tar -xf - -C "$tree"
  if [[ "$1" == 56 ]]; then cp -R src/. "$tree/src/"; fi
  echo "$1 $(git rev-parse "$2")"
  cd "$tree"
  ln -s "$deps" node_modules
  mkdir -p tests/format-preflight
  probe=tests/format-preflight/history.test.ts
  cp "$repo/tests/format-preflight/history.ts" "$probe"
  shift 2
  node_modules/.bin/vitest run --no-cache --maxWorkers=2 "$probe" "$@"
)
check 49 ca8d49b912e1cadfc75ff0b5ff8754e2f522a0b1
check 50a 155ddd25b6a69ddca3defb559e30e7e872ce6132
check 50 5cd5ac2b353c955221e23eb914ec4bf4cd4aa2a4 src/db/desktop/{formatFreeze,schema,projectIntegrity,projectExchange,projectExchangePayload,dailyBackup,catalog,projectMetadata,sessionHistory}.test.ts
check 51a f5a4e698a0743153df0a0df75fe07f194e50295b
check 51 08cee60b9676e95e958b7cbba6dfb33bd8fd432c
check 52 99ebd88f0944614eed738cb793436b3a2313cad1
check 53 39498872e903302b0ca05c1fac6e58304d047f69
check 54 72d1df58cb6dd5a3e7a2865c9581415cc80350b6
check 54b cadb43cd4
check 55 c585183c831d012a78a6fd6982b368eb1636846a
check 56 HEAD
