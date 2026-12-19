#!/bin/sh
# Full check of a fresh checkout: install, format, lint, typecheck, build, unit
# tests, integration tests against a PostgreSQL started here, the browser
# journey on the same PostgreSQL, the client generation check and the
# migrations check. Run it from anywhere: `sh scripts/full-check.sh`.
#
# Exit codes: 0 everything passed, 75 the environment failed (Docker, network)
# and not the code, 1 a check failed.
#
# The full output of every step is kept in the log directory printed at start.
# The browser journey runs the built API and web application: the build step
# comes before it.

set -u

EXIT_ENVIRONMENT=75
EXIT_CHECK_FAILED=1

repo_root=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo_root" || exit "$EXIT_CHECK_FAILED"

work_dir=$(mktemp -d)
summary_file="$work_dir/summary.txt"
compose_project="snitch-check-$$"
compose_file="scripts/full-check.compose.yaml"
is_postgres_started=false
is_environment_failed=false
is_check_failed=false

export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export CI=true

echo "full-check: logs in $work_dir"

stop_postgres() {
  if [ "$is_postgres_started" = true ]; then
    if ! docker compose -p "$compose_project" -f "$compose_file" down -v --remove-orphans >/dev/null 2>&1; then
      echo "full-check: warning: could not remove the containers of project $compose_project" >&2
    fi
  fi
}
trap stop_postgres EXIT
trap 'exit 130' INT TERM

# record <suite> <pass|fail|environment> [counts]
record() {
  echo "$1: $2${3:+ ($3)}" >>"$summary_file"
}

finish() {
  echo
  echo "== full-check summary =="
  cat "$summary_file"
  if [ "$is_check_failed" = true ]; then
    echo "full-check: failed"
    exit "$EXIT_CHECK_FAILED"
  fi
  if [ "$is_environment_failed" = true ]; then
    echo "full-check: environment failure (exit $EXIT_ENVIRONMENT)"
    exit "$EXIT_ENVIRONMENT"
  fi
  echo "full-check: passed"
  exit 0
}

# run_logged <suite> <command...>: output goes to the log, then to the screen.
run_logged() {
  suite_name="$1"
  shift
  echo
  echo "== $suite_name =="
  "$@" >"$work_dir/$suite_name.log" 2>&1
  suite_status=$?
  cat "$work_dir/$suite_name.log"
  return "$suite_status"
}

# run_suite <suite> <command...>: records pass or fail.
run_suite() {
  suite_name="$1"
  if run_logged "$@"; then
    record "$suite_name" pass
  else
    record "$suite_name" fail
    is_check_failed=true
  fi
}

# run_vitest_suite <suite> <command...>: the command gets Vitest reporter
# options, the counts come from its json report.
run_vitest_suite() {
  suite_name="$1"
  shift
  report_file="$work_dir/$suite_name.json"
  if run_logged "$suite_name" "$@" --reporter=default --reporter=json "--outputFile.json=$report_file"; then
    suite_result=pass
  else
    suite_result=fail
    is_check_failed=true
  fi
  suite_counts=$(node scripts/vitest-counts.mjs "$report_file" 2>/dev/null || echo "counts unavailable")
  record "$suite_name" "$suite_result" "$suite_counts"
}

is_network_failure() {
  grep -q -E 'ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET|ERR_PNPM_META_FETCH_FAIL' "$1"
}

for required_command in docker node pnpm; do
  if ! command -v "$required_command" >/dev/null 2>&1; then
    echo "full-check: $required_command is not installed"
    record "$required_command" environment
    is_environment_failed=true
    finish
  fi
done

if ! docker info >/dev/null 2>&1; then
  echo "full-check: Docker is not reachable"
  record docker environment
  is_environment_failed=true
  finish
fi

# 1. Install. Nothing else can run without it.
if ! run_logged install pnpm install --frozen-lockfile; then
  if is_network_failure "$work_dir/install.log"; then
    record install environment
    is_environment_failed=true
  else
    record install fail
    is_check_failed=true
  fi
  finish
fi
record install pass

# 2. Static checks and unit tests.
run_suite format pnpm format:check
run_suite lint pnpm lint
run_suite typecheck pnpm typecheck
run_suite build pnpm build
run_vitest_suite unit-api pnpm --filter api test:unit
run_vitest_suite unit-web pnpm --filter web test:unit

# 3. Integration tests against a PostgreSQL of this run.
echo
echo "== postgres =="
is_postgres_started=true
postgres_address=""
if docker compose -p "$compose_project" -f "$compose_file" up --detach --wait 2>&1; then
  postgres_address=$(docker compose -p "$compose_project" -f "$compose_file" port postgres 5432) || postgres_address=""
fi
if [ -n "$postgres_address" ]; then
  database_url="postgres://snitch:snitch@$postgres_address/snitch_check"
  run_vitest_suite integration env "DATABASE_URL=$database_url" pnpm test:integration
else
  record integration environment
  is_environment_failed=true
fi

# 3b. The browser journey, on the same PostgreSQL. The integration tests use
# databases of their own, so the check database is free for it.
if [ -n "$postgres_address" ]; then
  if run_logged e2e-browser pnpm exec playwright install chromium; then
    api_port=$(node scripts/free-port.mjs)
    web_port=$(node scripts/free-port.mjs)
    e2e_report_file="$work_dir/e2e.json"
    if run_logged e2e env "E2E_DATABASE_URL=$database_url" "E2E_API_PORT=$api_port" "E2E_WEB_PORT=$web_port" "PLAYWRIGHT_JSON_OUTPUT_NAME=$e2e_report_file" pnpm e2e --reporter=list,json; then
      e2e_result=pass
    else
      e2e_result=fail
      is_check_failed=true
    fi
    e2e_counts=$(node scripts/playwright-counts.mjs "$e2e_report_file" 2>/dev/null || echo "counts unavailable")
    record e2e "$e2e_result" "$e2e_counts"
  elif is_network_failure "$work_dir/e2e-browser.log"; then
    record e2e environment
    is_environment_failed=true
  else
    record e2e fail
    is_check_failed=true
  fi
else
  record e2e environment
  is_environment_failed=true
fi

# 4. The committed client and OpenAPI document match the code.
echo
echo "== client generation check =="
if run_logged client-generation pnpm generate:client; then
  stale_files=$(git status --porcelain -- api/openapi.json web/src/lib/api)
  if [ -z "$stale_files" ]; then
    record client-generation pass
  else
    echo "generated files differ from the committed ones:"
    echo "$stale_files"
    record client-generation fail
    is_check_failed=true
  fi
else
  record client-generation fail
  is_check_failed=true
fi

# 5. The committed migrations match the schema.
echo
echo "== migrations check =="
if run_logged migrations pnpm db:generate; then
  stale_migrations=$(git status --porcelain -- api/drizzle)
  if [ -z "$stale_migrations" ]; then
    record migrations pass
  else
    echo "the schema differs from the committed migrations:"
    echo "$stale_migrations"
    record migrations fail
    is_check_failed=true
  fi
else
  record migrations fail
  is_check_failed=true
fi

finish
