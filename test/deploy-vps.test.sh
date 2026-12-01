#!/usr/bin/env bash
set -euo pipefail
script=$(cd "$(dirname "$0")/.." && pwd)/.github/scripts/deploy-vps.sh
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/bin" "$scratch/app"
export PATH="$scratch/bin:$PATH"
export APP_DIR="$scratch/app" APP_REVISION="$(printf '%040d' 1)" DEPLOY_ID=100-1
export IMAGE_REF="ghcr.io/example/aihn@sha256:$(printf '%064d' 1)"
export PUBLIC_API_ORIGIN=https://api.example.test DATABASE_URL=fixture GHCR_USER=fixture GHCR_TOKEN=fixture
export DOCKER_LOG="$scratch/log"
cat > "$scratch/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$DOCKER_LOG"
case "$1 $2" in
  'login ghcr.io') cat >/dev/null ;;
  'image inspect'|'inspect --format')
    case "$*" in
      *Mounts*) printf '%s/storage\n' "$APP_DIR" ;;
      *) printf '%s\n' 'sha256:test-image' ;;
    esac ;;
  'run --rm')
    case "${*: -1}" in
      status) [[ "$MOCK_SCENARIO" != migration-* ]] ;;
      deploy) [[ "$MOCK_SCENARIO" != migration-error ]] ;;
      --init) true ;;
    esac ;;
  'exec aihn-backend')
    [[ "$*" == *127.0.0.1* || "$MOCK_SCENARIO" == success ]] ;;
  'ps -a') printf '%s\n' aihn-backend-previous-90-1 aihn-backend-previous-100-1 ;;
esac
MOCK
for name in sleep chown; do
  printf '#!/usr/bin/env bash\nexit 0\n' > "$scratch/bin/$name"
done
chmod +x "$scratch/bin/"*

assert_absent() {
  if grep "$@" "$DOCKER_LOG" >/dev/null; then
    echo "Unexpected Docker command matching $*" >&2
    exit 1
  fi
}

export MOCK_SCENARIO=success
bash "$script" >/dev/null
grep -Fq 'rm aihn-backend-previous-90-1' "$DOCKER_LOG"
grep -Fq 'node dist/seed/prisma/seed.js --init' "$DOCKER_LOG"
assert_absent -F 'prisma migrate deploy'

: > "$DOCKER_LOG"
PUBLIC_API_ORIGIN= MOCK_SCENARIO=public-failure bash "$script" > "$scratch/local"
grep -q 'Ready on loopback' "$scratch/local"
assert_absent -F 'https://api.example.test'

for MOCK_SCENARIO in public-failure migration-public-failure migration-error; do
  : > "$DOCKER_LOG"
  if bash "$script" >/dev/null 2>&1; then
    echo "Expected failure for $MOCK_SCENARIO" >&2
    exit 1
  fi
  assert_absent '^ps '
  if [[ $MOCK_SCENARIO == public-failure ]]; then
    grep -Fq 'rename aihn-backend-previous-100-1 aihn-backend' "$DOCKER_LOG"
    grep -Fxq 'start aihn-backend' "$DOCKER_LOG"
  else
    grep -Fq 'prisma migrate deploy' "$DOCKER_LOG"
    assert_absent -Fx 'start aihn-backend'
  fi
  if [[ $MOCK_SCENARIO != migration-error ]]; then
    grep -Fxq 'rm -f aihn-backend' "$DOCKER_LOG"
  fi
done
echo 'Deploy gate and rollback checks passed.'
