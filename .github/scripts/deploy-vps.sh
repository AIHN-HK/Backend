#!/usr/bin/env bash
set -euo pipefail

: "${APP_DIR:?Missing APP_DIR}" "${IMAGE_REF:?Missing image digest}" "${APP_REVISION:?Missing revision}"
: "${DATABASE_URL:?Missing DATABASE_URL}"
: "${GHCR_TOKEN:?Missing GHCR token}" "${GHCR_USER:?Missing GHCR user}"
: "${PORT:=3000}" "${PUBLIC_API_ORIGIN:=}" "${DEPLOY_ID:?Missing deployment ID}"

if [[ -n "$PUBLIC_API_ORIGIN" && ! "$PUBLIC_API_ORIGIN" =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?/?$ ]]; then
  echo 'PUBLIC_API_ORIGIN must be an HTTPS origin.' >&2
  exit 1
fi
if [[ ! "$DEPLOY_ID" =~ ^[0-9]+-[0-9]+$ || ! "$APP_REVISION" =~ ^[a-f0-9]{40}$ ||
  ! "$IMAGE_REF" =~ @sha256:[a-f0-9]{64}$ ]]; then
  echo 'Invalid deployment ID, revision or image digest.' >&2
  exit 1
fi

cd "$APP_DIR"
exec 9>.aihn-deploy.lock
flock -n 9
mkdir -p public/exports storage

server=aihn-backend
backup="aihn-backend-previous-$DEPLOY_ID"
previous=
candidate=false
migration_attempted=false

on_exit() {
  local result=$?
  if (( result == 0 )); then return; fi
  set +e
  if [[ $candidate == true ]] && docker container inspect "$server" >/dev/null 2>&1; then
    docker rm -f "$server" >/dev/null
  fi
  if [[ -z $previous ]]; then return; fi
  if [[ $migration_attempted == true ]]; then
    echo "Migration ran or failed. $previous is retained and stopped. Review DB compatibility before restarting it." >&2
    return
  fi
  if [[ $previous != "$server" ]]; then
    docker rename "$previous" "$server" || return
  fi
  docker start "$server" >/dev/null
}
trap on_exit EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin
unset GHCR_TOKEN
docker pull "$IMAGE_REF"
expected_image=$(docker image inspect --format '{{.Id}}' "$IMAGE_REF")

up_to_date=false
if docker run --rm --network host -e DATABASE_URL "$IMAGE_REF" pnpm exec prisma migrate status; then
  up_to_date=true
fi

if docker container inspect "$server" >/dev/null 2>&1; then
  previous=$server
  docker stop "$server" >/dev/null
  storage_mount=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app/storage"}}{{.Source}}{{end}}{{end}}' "$server")
  if [[ "$storage_mount" != "$(pwd -P)/storage" ]]; then
    docker cp "$server:/app/storage/." ./storage
  fi
  docker rename "$server" "$backup"
  previous=$backup
fi
chown -R 1001:1001 storage

if [[ $up_to_date == false ]]; then
  # Old workers must be stopped before migrations that change stored token formats.
  migration_attempted=true
  docker run --rm --network host -e DATABASE_URL "$IMAGE_REF" pnpm exec prisma migrate deploy
fi
docker run --rm --network host -e DATABASE_URL "$IMAGE_REF" node dist/seed/prisma/seed.js --init

candidate=true
docker run -d --name "$server" --restart unless-stopped --network host \
  --dns 8.8.8.8 --dns 1.1.1.1 \
  -v "$(pwd -P)/public/exports:/app/public/exports" \
  -v "$(pwd -P)/storage:/app/storage" \
  -e NODE_ENV=production -e API_VERSION=v1 -e "PORT=$PORT" -e APP_REVISION \
  -e DATABASE_URL -e JWT_ACCESS_SECRET -e JWT_REFRESH_SECRET \
  -e JWT_ACCESS_EXPIRATION -e JWT_REFRESH_EXPIRATION -e OTP_HASH_SECRET \
  -e MAIL_FROM -e SENDGRID_API_KEY -e REDIS_HOST -e REDIS_PORT -e REDIS_PASSWORD \
  -e AI_WS_URL -e AI_CONNECT_TIMEOUT_MS -e AI_IDLE_TIMEOUT_MS -e AI_MAX_DURATION_MS \
  -e CHAT_TURN_LEASE_MS -e CHAT_RETENTION_DAYS -e CORS_ORIGINS -e TRUST_PROXY_HOPS "$IMAGE_REF"
[[ "$(docker inspect --format '{{.Image}}' "$server")" == "$expected_image" ]]

check_ready() {
  docker exec "$server" node --input-type=module -e '
    const [base, rev] = [process.argv[1].replace(/\/$/, ""), process.argv[2]];
    const headers = { "Cache-Control": "no-cache" };
    const readyRes = await fetch(`${base}/api/v1/health/ready`, {
      redirect: "error", signal: AbortSignal.timeout(4000), headers,
    });
    const readyBody = await readyRes.json();
    if (readyRes.status !== 200 || readyRes.headers.get("x-aihn-revision") !== rev ||
        readyBody.data?.status !== "ready" || readyBody.data.checks?.database !== true ||
        readyBody.data.checks?.redis !== true) process.exit(1);

    const [catalogRes, careersRes] = await Promise.all([
      fetch(`${base}/api/v1/guest-assessment/catalog`, { redirect: "error", signal: AbortSignal.timeout(4000), headers }),
      fetch(`${base}/api/v1/careers?limit=1&page=1`, { redirect: "error", signal: AbortSignal.timeout(4000), headers }),
    ]);
    const [catalogBody, careersBody] = await Promise.all([catalogRes.json(), careersRes.json()]);
    if (catalogRes.status !== 200 || !Array.isArray(catalogBody.data?.questions) ||
        catalogBody.data.questions.length < 108 ||
        careersRes.status !== 200 || !(careersBody.data?.total > 0)) process.exit(1);
  ' "$1" "$APP_REVISION"
}

ready=false
for ((attempt = 1; attempt <= 20; attempt++)); do
  if check_ready "http://127.0.0.1:$PORT" &&
    { [[ -z "$PUBLIC_API_ORIGIN" ]] || check_ready "$PUBLIC_API_ORIGIN"; }; then
    ready=true
    break
  fi
  sleep 3
done
if [[ $ready == false ]]; then
  echo 'Deployment failed readiness through the local or public origin.' >&2
  exit 1
fi

trap - EXIT
if [[ -n $previous ]]; then
  docker ps -a --format '{{.Names}}' | while IFS= read -r name; do
    if [[ $name =~ ^aihn-backend-previous-[0-9]+-[0-9]+$ && $name != "$previous" ]]; then
      docker rm "$name" >/dev/null || true
    fi
  done || echo 'Could not clean up older rollback containers.' >&2
fi
if [[ -z "$PUBLIC_API_ORIGIN" ]]; then
  echo 'Ready on loopback. Configure PUBLIC_API_ORIGIN to verify readiness through the public proxy.'
fi
echo "Ready: $APP_REVISION ($IMAGE_REF)"
