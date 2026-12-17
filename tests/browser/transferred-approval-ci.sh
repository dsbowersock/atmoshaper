#!/usr/bin/env bash
set -euo pipefail

run_settings=false
if [[ "${1:-}" == "--with-settings" ]]; then
  run_settings=true
  shift
fi

# Select only the cases assigned to this job by the ordinary project/spec lane map.
run_transferred=true
if [[ -n "${PLAYWRIGHT_CI_LANE:-}" ]]; then
  run_transferred=$(node --input-type=module -e '
    import { resolveCiBrowserQaLaneProjects } from "./tests/browser/ci-lanes.mjs"
    const projects = resolveCiBrowserQaLaneProjects(process.env.PLAYWRIGHT_CI_LANE)
    console.log(projects?.some(({ testMatch }) => testMatch.includes("**/transferred-approval.spec.ts")) ?? true)
  ')
fi
if [[ "$run_settings" == true ]]; then
  run_settings=$(node tests/browser/signed-in-settings-ci.mjs --assigned)
fi
if [[ "$run_transferred" != true && "$run_settings" != true ]]; then exit 0; fi

db_container=
proxy_pid=
fixture_dir=$(mktemp -d)
cleanup() {
  if [[ -n "$proxy_pid" ]]; then
    kill "$proxy_pid" 2>/dev/null || true
    wait "$proxy_pid" 2>/dev/null || true
  fi
  if [[ -n "$db_container" ]]; then docker rm -f "$db_container" >/dev/null; fi
  rm -rf -- "$fixture_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

db_container=$(docker run --detach --rm --publish 127.0.0.1:35432:5432 \
  --env POSTGRES_USER=handoff_qa --env POSTGRES_PASSWORD=handoff_qa --env POSTGRES_DB=handoff_qa \
  --tmpfs /var/lib/postgresql/data postgres:17)
for attempt in {1..60}; do
  if docker exec "$db_container" pg_isready -q -h 127.0.0.1 -U handoff_qa -d handoff_qa; then break; fi
  if [[ $attempt == 60 ]]; then
    echo "Disposable PostgreSQL did not start." >&2
    exit 1
  fi
  sleep 1
done

export DATABASE_URL=postgresql://handoff_qa:handoff_qa@127.0.0.1:35432/handoff_qa
export DIRECT_URL="$DATABASE_URL"
export VERCEL_ENV=development
export MASSAGELAB_BROWSER_QA_DATABASE=1
export MASSAGELAB_BROWSER_QA_DATABASE_URL="$DATABASE_URL"
export MASSAGELAB_BROWSER_QA_DIRECT_URL="$DIRECT_URL"
MASSAGELAB_BROWSER_QA_DATABASE_FINGERPRINT=$(npm run --silent browser-qa:db:target -- --print-fingerprint)
export MASSAGELAB_BROWSER_QA_DATABASE_FINGERPRINT
export NEXT_PUBLIC_ATMOSHAPER_BROWSER_QA=1
export ATMO_TRANSFERRED_APPROVAL_LOOPBACK=1
export PLAYWRIGHT_BASE_URL=http://localhost:3010
export PLAYWRIGHT_PORT=3010

npm run prisma:migrate:deploy
node tests/browser/transferred-approval-postgres.mjs >"$fixture_dir/postgres-proxy.log" 2>&1 &
proxy_pid=$!
for attempt in {1..30}; do
  if grep -Fq 'fixture is listening' "$fixture_dir/postgres-proxy.log"; then break; fi
  if [[ $attempt == 30 ]] || ! kill -0 "$proxy_pid" 2>/dev/null; then
    cat "$fixture_dir/postgres-proxy.log" >&2
    exit 1
  fi
  sleep 1
done

if [[ "$run_transferred" == true ]]; then
  npm run test:browser -- transferred-approval.spec.ts --output=test-results/transferred-approval "$@"
fi
if [[ "$run_settings" == true ]]; then
  node tests/browser/signed-in-settings-ci.mjs "$fixture_dir/settings-report.json"
fi
