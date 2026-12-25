#!/usr/bin/env bash
# Starts the app on port 3100 against the test database, the way tests/README.md describes, and waits until it answers.
#   scripts/ci-start-app.sh plain|both|sso
# Needs DATABASE_URL (default: the hrd_test database of a local MariaDB with root/root) and a migrated database.
# Leaves the server running in the background; its log is /tmp/app.log.
set -euo pipefail

mode="${1:-plain}"
export DATABASE_URL="${DATABASE_URL:-mysql://root:root@127.0.0.1:3306/hrd_test}"
export METRICS_TOKEN="${METRICS_TOKEN:-ci-metrics-token-ci-metrics-token-0123456789}"
export LOG_FORMAT=json
# The webhook tests call a receiver on this machine (plain http, 127.0.0.1): refused unless private networks are allowed.
export WEBHOOK_ALLOW_PRIVATE_NETWORK=1
# The Teams tests answer Graph themselves (a test double on 127.0.0.1:4020, outside production only).
export TEAMS_TENANT_ID=11111111-1111-4111-8111-111111111111 TEAMS_CLIENT_ID=22222222-2222-4222-8222-222222222222 TEAMS_CLIENT_SECRET=teams-test-secret
export TEAMS_LOGIN_URL=http://127.0.0.1:4020/login TEAMS_GRAPH_URL=http://127.0.0.1:4020/graph

case "$mode" in
  plain) ;;
  both | sso)
    export AUTH_MODE="$mode"
    export OIDC_ISSUER=http://127.0.0.1:4010 OIDC_CLIENT_ID=test-client OIDC_CLIENT_SECRET=test-secret
    export APP_BASE_URL=http://localhost:3100
    export SCIM_TOKEN=scim-test-token-scim-test-token-0123456789
    export SSO_LOCAL_ADMIN_EMAILS=admin@company.internal
    [ "$mode" = sso ] && export OIDC_LOGOUT_AT_IDP=true
    ;;
  *) echo "usage: $0 plain|both|sso" >&2; exit 2 ;;
esac

nohup npm run dev -- -p 3100 > /tmp/app.log 2>&1 &

for _ in $(seq 1 90); do
  if curl -sf http://localhost:3100/api/health > /dev/null; then break; fi
  sleep 2
done
curl -sf http://localhost:3100/api/health > /dev/null || { echo "The app did not start:"; tail -40 /tmp/app.log; exit 1; }

# The first request of each route compiles it in development: do that now, not in the middle of a test.
for path in /login /forgot-password /reset-password /change-password /api/auth/me /api/auth/config /api/demo /api/employees /api/plans; do
  curl -s -o /dev/null "http://localhost:3100$path" || true
done
echo "App ready ($mode)."
