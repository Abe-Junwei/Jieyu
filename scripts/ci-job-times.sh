#!/usr/bin/env bash
# Usage: bash scripts/ci-job-times.sh [--summary] RUN_ID [RUN_ID ...] inside the GitHub repo.
# Job creation to start includes dependencies. Keep attempts separate from queueing.
set -euo pipefail
summary=false
if [[ "${1:-}" == --summary ]]; then summary=true; shift; fi
if (( $# == 0 )); then echo 'Pass one or more GitHub Actions run IDs' >&2; exit 2; fi
fetch_jobs() {
  for id in "$@"; do
    [[ "$id" =~ ^[0-9]+$ ]] || { echo "Invalid run ID: $id" >&2; return 2; }
    # GitHub can include a prior successful job in a later attempt with its original
    # start time but a new creation timestamp. It never ran again.
    gh api --paginate "repos/{owner}/{repo}/actions/runs/$id/jobs?filter=all&per_page=100" |
      jq -c '.jobs |= map(select(.run_attempt <= 1 or (.started_at and .created_at and .started_at < .created_at | not)))'
  done
}

if $summary; then
  # Count job retries by run + name. A recovery is evidence for review, not proof of flakiness.
  fetch_jobs "$@" | jq -sr '
    def seconds($a; $b): ($b | fromdateiso8601) - ($a | fromdateiso8601);
    def percentile($p): sort | if length == 0 then "-" else .[(length * $p | ceil) - 1] end;
    (["job","completed","failures","reruns","failed_then_passed","created_to_start_p50_s","created_to_start_p90_s","runtime_p50_s","runtime_p90_s"]),
    ([.[].jobs[]] | unique_by(.id) | group_by(.name)[] |
      . as $jobs |
      map(select(.conclusion == "success" or .conclusion == "failure")) as $done |
      [$done[] | select(.created_at and .started_at) | seconds(.created_at;.started_at)] as $start |
      [$done[] | select(.started_at and .completed_at) | seconds(.started_at;.completed_at)] as $time |
      [$jobs[0].name, ($done|length), ($done|map(select(.conclusion=="failure"))|length),
       ($jobs|map(select(.run_attempt > 1 and .started_at and .conclusion != "skipped"))|length),
       ($done|group_by(.run_id)|map(sort_by(.run_attempt) |
         select(any(.[]; .conclusion=="failure") and last.conclusion=="success"))|length),
       ($start|percentile(0.5)), ($start|percentile(0.9)), ($time|percentile(0.5)), ($time|percentile(0.9))])
    | @tsv'
  exit
fi

printf 'run\tattempt\tjob\tresult\tcreated_to_start_s\truntime_s\tstarted_utc\n'
fetch_jobs "$@" |
  jq -r '
      def elapsed($a; $b): if $a and $b and $b >= $a and .conclusion != "skipped" then ($b|fromdateiso8601) - ($a|fromdateiso8601) else "-" end;
      .jobs[] | [.run_id, .run_attempt, .name, (.conclusion // .status),
        elapsed(.created_at; .started_at), elapsed(.started_at; .completed_at),
        (.started_at // "-")] | @tsv'
