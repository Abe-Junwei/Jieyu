#!/usr/bin/env bash
# Only accept the exact PR merge tree and regular files. Any uncertainty runs full CI.
set -eu
base=${1:-}
[[ "$base" =~ ^[0-9a-f]{40}$ ]] || exit 1
[[ "$(git rev-parse HEAD^1)" == "$base" ]] || exit 1
changes=$(mktemp)
trap 'rm -f "$changes"' EXIT
git diff --no-renames --raw -z "$base" HEAD -- > "$changes"
[[ -s "$changes" ]] || exit 1
while IFS= read -r -d '' header; do
  IFS= read -r -d '' path || exit 1
  case "$header" in
    ':100644 100644 '*M|':000000 100644 '*A) ;;
    *) exit 1 ;;
  esac
  case "$path" in
    README.md|AGENTS.md|ENGINEERING.md|AI_QUICKSTART.md) ;;
    docs/execution/plans/*.md|docs/execution/specs/*.md|docs/adr/*.md) ;;
    design/jieyu-paper/DESIGN.md|design/jieyu-paper/SKILL.md|design/jieyu-paper/design-registry.json) ;;
    *) exit 1 ;;
  esac
done < "$changes"
