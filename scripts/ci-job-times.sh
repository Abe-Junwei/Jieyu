#!/usr/bin/env bash
# Usage: bash scripts/ci-job-times.sh RUN_ID [RUN_ID ...] inside the GitHub repo.
# Job creation to start includes dependencies. Keep attempts separate from queueing.
set -euo pipefail
if (( $# == 0 )); then echo 'Pass one or more GitHub Actions run IDs' >&2; exit 2; fi
printf 'run\tattempt\tjob\tresult\tcreated_to_start_s\truntime_s\tstarted_utc\n'
for id in "$@"; do
  [[ "$id" =~ ^[0-9]+$ ]] || { echo "Invalid run ID: $id" >&2; exit 2; }
  gh api --paginate "repos/{owner}/{repo}/actions/runs/$id/jobs?filter=all&per_page=100" |
    jq -r '
      def elapsed($a; $b): if $a and $b then ($b|fromdateiso8601) - ($a|fromdateiso8601) else "-" end;
      .jobs[] | [.run_id, .run_attempt, .name, (.conclusion // .status),
        elapsed(.created_at; .started_at), elapsed(.started_at; .completed_at),
        (.started_at // "-")] | @tsv'
done
