#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
script="$script_dir/backup_supabase_prod.sh"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

mock_bin="$scratch/bin"
mock_log="$scratch/client.log"
output="$scratch/output"
mock_socket="$scratch/docker.sock"
python3 - "$mock_socket" <<'PY_SOCKET'
import socket
import sys

with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as endpoint:
    endpoint.bind(sys.argv[1])
PY_SOCKET
test_password='fixture:back\slash$only'
ca_file="$scratch/supabase-project-ca.crt"
printf '%s\n' '-----BEGIN CERTIFICATE-----' 'SUPABASE-TEST-CA-ONLY' '-----END CERTIFICATE-----' > "$ca_file"
mkdir -p -- "$mock_bin"
touch "$mock_log"

fail() {
  printf 'FAIL %s\n' "$1" >&2
  exit 1
}

cat > "$mock_bin/client" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
client=${0##*/}
if [[ ${1:-} == --version ]]; then
  printf '%s version\n' "$client" >> "$BACKUP_MOCK_LOG"
  printf '%s (PostgreSQL) %s.9\n' "$client" "${BACKUP_MOCK_MAJOR:-17}"
  exit 0
fi

printf '%s invoked\n' "$client" >> "$BACKUP_MOCK_LOG"

for arg in "$@"; do
  [[ $arg != *"$BACKUP_MOCK_PASSWORD"* ]] || exit 31
done

if [[ $client != pg_restore ]]; then
  [[ ${PGPASSWORD:-} == "$BACKUP_MOCK_PASSWORD" ]] || exit 32
  [[ "$*" == *"--username=postgres.hpsyrxealsizqrxyjuoc"* ]] || exit 33
  [[ "$*" == *"--host=aws-1-eu-west-1.pooler.supabase.com"* ]] || exit 34
  [[ "$*" == *"--port=5432"* ]] || exit 35
  [[ "$*" == *"--dbname=postgres"* && "$*" == *"--no-password"* ]] || exit 36
  [[ ${PGSSLMODE:-} == verify-full && ${PGSSLROOTCERT:-} == "$BACKUP_MOCK_CA_FILE" ]] || exit 37
  [[ -z ${PGHOSTADDR:-} && -z ${PGSERVICE:-} && -z ${PGOPTIONS:-} ]] || exit 38
fi

case "$client" in
  psql)
    [[ "$*" == *current_database* && "$*" == *server_version_num* ]] || exit 39
    case "${BACKUP_MOCK_MODE:-ok}" in
      auth)
        printf 'password authentication failed for user (fixture diagnostic): %s\n' "$BACKUP_MOCK_PASSWORD" >&2
        exit 2
        ;;
      server16)
        printf 'postgres|postgres|160012\n'
        ;;
      wrong_database)
        printf 'other_database|postgres|170012\n'
        ;;
      *)
        printf 'postgres|postgres|170012\n'
        ;;
    esac
    ;;
  pg_dump)
    [[ " $* " == *' -Fc '* || " $* " == *' --format=custom '* ]] || exit 40
    [[ " $* " == *' --no-owner '* && " $* " == *' --no-acl '* ]] || exit 41
    if [[ ${BACKUP_MOCK_MODE:-ok} == empty_dump ]]; then exit 0; fi
    printf 'PGDMP\a fixture archive\n'
    if [[ ${BACKUP_MOCK_MODE:-ok} == dump_error ]]; then
      printf 'fixture pg_dump stderr %s\n' "$BACKUP_MOCK_PASSWORD" >&2
      exit 1
    fi
    ;;
  pg_restore)
    if [[ " $* " == *' --list '* || " $* " == *' -l '* ]]; then
      printf 'pg_restore list\n' >> "$BACKUP_MOCK_LOG"
      if [[ ${BACKUP_MOCK_MODE:-ok} == bad_archive ]]; then
        printf 'fixture pg_restore stderr %s\n' "$BACKUP_MOCK_PASSWORD" >&2
        exit 1
      fi
      printf '; Archive created by PostgreSQL 17.9\n'
    elif [[ " $* " == *' --file=/dev/null '* || " $* " == *' --file /dev/null '* || " $* " == *' -f /dev/null '* ]]; then
      printf 'pg_restore decode\n' >> "$BACKUP_MOCK_LOG"
      [[ ${BACKUP_MOCK_MODE:-ok} != bad_payload ]] || exit 1
    else
      exit 42
    fi
    ;;
  *) exit 43 ;;
esac
MOCK
chmod 700 "$mock_bin/client"
for client in psql pg_dump pg_restore; do
  ln -s client "$mock_bin/$client"
done

cat > "$mock_bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail

[[ ${1:-} == --host && ${2:-} == "unix://$BACKUP_MOCK_SOCKET" ]] || exit 64
[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_CONTEXT:-} && -z ${DOCKER_TLS_VERIFY:-} ]] || exit 65
shift 2

case ${1:-} in
  info|version) printf 'mock Docker daemon\n'; exit 0 ;;
  run) shift ;;
  *) exit 51 ;;
esac

# Docker options must not provide a password through process arguments or
# per-container environment metadata. Reject this even for synthetic secrets.
[[ -z ${PGPASSWORD:-} && -z ${BASBAR_BACKUP_PASSWORD:-} ]] || exit 52
options=()
while [[ $# -gt 0 && $1 != postgres:17 ]]; do
  options+=("$1")
  shift
done
[[ ${1:-} == postgres:17 ]] || exit 53
shift
for arg in "${options[@]}" "$@"; do
  [[ $arg != *"$BACKUP_MOCK_PASSWORD"* ]] || exit 54
done
if printf '%s\n' "${options[@]}" | grep -Eq '^(--env(=|$)|--env-file(=|$)|--mount(=|$)|--volume(=|$)|-e|-v)'; then
  exit 55
fi

client=
for arg in "$@"; do
  case "$arg" in psql|pg_dump|pg_restore) client=$arg; break ;; esac
done

if [[ " $* " == *' --version '* && -n $client ]]; then
  printf 'docker %s version\n' "$client" >> "$BACKUP_MOCK_LOG"
  printf '%s (PostgreSQL) 17.9\n' "$client"
  exit 0
fi

printf 'docker %s invoked\n' "$client" >> "$BACKUP_MOCK_LOG"
case "$client" in
  psql|pg_dump)
    [[ " ${options[*]} " == *' --read-only '* && " ${options[*]} " == *' --tmpfs '* ]] || exit 56
    [[ " ${options[*]} " == *' -i '* || " ${options[*]} " == *' --interactive '* ]] || exit 57
    [[ "$*" == *"--username=postgres.hpsyrxealsizqrxyjuoc"* ]] || exit 66
    [[ "$*" == *"--host=aws-1-eu-west-1.pooler.supabase.com"* ]] || exit 67
    [[ "$*" == *"--port=5432"* && "$*" == *"--dbname=postgres"* && "$*" == *"--no-password"* ]] || exit 68
    IFS= read -r record || exit 58
    certs=$(cat)
    [[ $certs == *'-----BEGIN CERTIFICATE-----'* ]] || exit 59
    escaped=${BACKUP_MOCK_PASSWORD//\\/\\\\}
    escaped=${escaped//:/\\:}
    [[ $record == "aws-1-eu-west-1.pooler.supabase.com:5432:postgres:postgres.hpsyrxealsizqrxyjuoc:$escaped" ]] || exit 60
    if [[ $client == psql && ${BACKUP_MOCK_MODE:-ok} == auth ]]; then
      printf 'password authentication failed (fixture Docker diagnostic): %s\n' "$BACKUP_MOCK_PASSWORD" >&2
      exit 2
    fi
    if [[ $client == psql ]]; then
      printf 'postgres|postgres|170012\n'
    else
      [[ " $* " == *' -Fc '* && " $* " == *' --no-owner '* && " $* " == *' --no-acl '* ]] || exit 69
      printf 'PGDMP\a fixture Docker archive\n'
    fi
    ;;
  pg_restore)
    [[ " ${options[*]} " == *' --network none '* ]] || exit 70
    archive=$(cat)
    [[ $archive == PGDMP* ]] || exit 61
    if [[ " $* " == *' --list '* || " $* " == *' -l '* ]]; then
      printf 'docker pg_restore list\n' >> "$BACKUP_MOCK_LOG"
      printf '; Archive created by PostgreSQL 17.9\n'
    elif [[ " $* " == *' --file=/dev/null '* || " $* " == *' --file /dev/null '* || " $* " == *' -f /dev/null '* ]]; then
      printf 'docker pg_restore decode\n' >> "$BACKUP_MOCK_LOG"
    else
      exit 62
    fi
    ;;
  *) exit 63 ;;
esac
MOCK
chmod 700 "$mock_bin/docker"

# Detach from the caller's controlling terminal so missing credentials cannot
# prompt or hang in either CI or an interactive test invocation.
run_backup() {
  local environment=(
    "PATH=$mock_bin:$PATH"
    "LC_ALL=C"
    "BACKUP_MOCK_LOG=$mock_log"
    "BACKUP_MOCK_SOCKET=$mock_socket"
    "BASBAR_BACKUP_DOCKER_SOCKET=$mock_socket"
    "BACKUP_MOCK_PASSWORD=$test_password"
    "BACKUP_MOCK_CA_FILE=$ca_file"
    "BASBAR_BACKUP_CA_CERT=$ca_file"
  )
  setsid --wait env -i "${environment[@]}" "$@" </dev/null >"$output" 2>&1
}

expect_failure() {
  local case_name=$1
  shift
  if run_backup "$@"; then fail "$case_name should fail"; fi
  if grep -Fq -- "$test_password" "$output"; then
    fail "$case_name printed a password"
  fi
}

reset_log() {
  : > "$mock_log"
}

assert_no_invocation() {
  local client=$1
  if grep -Fxq -- "$client invoked" "$mock_log"; then
    fail "$client invoked unexpectedly"
  fi
}

assert_empty_destination() {
  local destination=$1
  if [[ -d $destination ]]; then
    [[ -z $(find "$destination" -mindepth 1 -print -quit) ]] ||
      fail "failed backup left files in its destination"
  fi
}

[[ -f $script ]] || fail "backup script missing"
bash -n "$script"

# Tool diagnostics must work without obtaining a secret or opening a database connection.
reset_log
run_backup bash "$script" --backend native --check-tools || fail "tools-only check"
grep -Fxq 'pg_dump version' "$mock_log" || fail "pg_dump version was not checked"
assert_no_invocation psql
assert_no_invocation pg_dump

# The official project CA is required before any credential collection/network access.
reset_log
expect_failure "missing project CA" "BASBAR_BACKUP_CA_CERT=$scratch/no-such-ca.crt" \
  "BASBAR_BACKUP_PASSWORD=$test_password" bash "$script" --backend native --preflight
grep -Fq 'BLOCKED_ON_SUPABASE_CA' "$output" || fail "missing CA message absent"
assert_no_invocation psql
assert_no_invocation pg_dump

# Connection destination validation and missing credentials fail before any network client invocation.
invalid_targets=(
  'PGHOST=aws-2-eu-west-1.pooler.supabase.com'
  'PGUSER=postgres'
  'PGUSER=postgres.vfdrmkxttwtolotxjcso'
  'PGPORT=6543'
  'PGDATABASE=other'
)
for variable in "${invalid_targets[@]}"; do
  reset_log
  expect_failure "$variable" "$variable" "BASBAR_BACKUP_PASSWORD=$test_password" bash "$script" --backend native --preflight
  assert_no_invocation psql
done

reset_log
expect_failure "missing password" "PGPASSWORD=$test_password" bash "$script" --backend native --preflight
assert_no_invocation psql

reset_log
expect_failure "multiline password" "BASBAR_BACKUP_PASSWORD=$test_password"$'\nsecond-line' \
  bash "$script" --backend native --preflight
assert_no_invocation psql

reset_log
expect_failure "unsupported native client" "BACKUP_MOCK_MAJOR=16" \
  "BASBAR_BACKUP_PASSWORD=$test_password" bash "$script" --backend native --preflight
assert_no_invocation psql

# Successful authentication only. Contradictory ambient libpq knobs must be ignored.
reset_log
run_backup "BASBAR_BACKUP_PASSWORD=$test_password" \
  PGHOSTADDR=192.0.2.1 PGSERVICE=untrusted PGOPTIONS=-unsafe PGSSLMODE=disable \
  bash "$script" --backend native --preflight || fail "successful preflight"
grep -Fxq 'psql invoked' "$mock_log" || fail "preflight did not call psql"
assert_no_invocation pg_dump
if grep -Fq -- "$test_password" "$output"; then fail "preflight printed a password"; fi

for mode in auth server16 wrong_database; do
  reset_log
  expect_failure "$mode preflight" "BASBAR_BACKUP_PASSWORD=$test_password" \
    "BACKUP_MOCK_MODE=$mode" bash "$script" --backend native --backup-dir "$scratch/$mode"
  grep -Fxq 'psql invoked' "$mock_log" || fail "$mode did not reach preflight"
  assert_no_invocation pg_dump
  assert_empty_destination "$scratch/$mode"
done

# Test a descriptor source with shell metacharacters and no injected secret variable.
reset_log
(
  exec 9<<<"$test_password"
  run_backup bash "$script" --backend native --password-fd 9 --preflight
) || fail "file descriptor preflight"
grep -Fxq 'psql invoked' "$mock_log" || fail "file descriptor did not reach psql"
assert_no_invocation pg_dump

# Ensure a backup is never staged inside a different repository, either.
reset_log
git init -q "$scratch/other-repo"
expect_failure "Git destination" "BASBAR_BACKUP_PASSWORD=$test_password" \
  bash "$script" --backend native --backup-dir "$scratch/other-repo/backups"
assert_empty_destination "$scratch/other-repo/backups"
assert_no_invocation pg_dump

# Dump or validation failures must remove transient files, including incomplete
# output already written by pg_dump and archives whose TOC can still be read.
for mode in dump_error empty_dump bad_archive bad_payload; do
  reset_log
  destination="$scratch/failure-$mode"
  expect_failure "$mode" "BASBAR_BACKUP_PASSWORD=$test_password" \
    "BACKUP_MOCK_MODE=$mode" bash "$script" --backend native --backup-dir "$destination"
  grep -Fxq 'pg_dump invoked' "$mock_log" || fail "$mode did not exercise pg_dump"
  assert_empty_destination "$destination"
done

reset_log
destination="$scratch/success"
run_backup "BASBAR_BACKUP_PASSWORD=$test_password" \
  bash "$script" --backend native --backup-dir "$destination" || fail "valid archive"
if grep -Fq -- "$test_password" "$output"; then fail "backup printed a password"; fi
grep -Fxq 'pg_restore list' "$mock_log" || fail "archive TOC was not validated"
grep -Fxq 'pg_restore decode' "$mock_log" || fail "archive was not decoded"
mapfile -t archives < <(find "$destination" -type f -name '*.dump')
[[ ${#archives[@]} == 1 && -s ${archives[0]} ]] || fail "complete archive missing"
archive=${archives[0]}
[[ $(stat -c %a -- "$destination") == 700 ]] || fail "destination is not private"
[[ $(stat -c %a -- "$(dirname -- "$archive")") == 700 ]] || fail "archive directory is not private"
[[ $(stat -c %a -- "$archive") == 600 ]] || fail "archive is not private"
[[ -z $(find "$destination" -name '*.partial' -print -quit) ]] || fail "partial files remain"
manifest=$(find "$(dirname -- "$archive")" -maxdepth 1 -type f -iname '*sha256*' -print -quit)
[[ -n $manifest && $(stat -c %a -- "$manifest") == 600 ]] || fail "private SHA-256 manifest missing"
(cd -- "$(dirname -- "$archive")" && sha256sum --status --check "$(basename -- "$manifest")") ||
  fail "manifest verification failed"

# Verify both Docker authenticated commands consume the expected stdin record
# and archive validation reads the archive over stdin, without host mounts.
reset_log
destination="$scratch/docker-success"
run_backup "BASBAR_BACKUP_PASSWORD=$test_password" \
  DOCKER_HOST=tcp://192.0.2.1:2376 DOCKER_CONTEXT=remote DOCKER_TLS_VERIFY=1 \
  bash "$script" --backend docker --backup-dir "$destination" || fail "Docker archive and password transport"
grep -Fxq 'docker psql invoked' "$mock_log" || fail "Docker preflight missing"
grep -Fxq 'docker pg_dump invoked' "$mock_log" || fail "Docker dump missing"
grep -Fxq 'docker pg_restore list' "$mock_log" || fail "Docker TOC validation missing"
grep -Fxq 'docker pg_restore decode' "$mock_log" || fail "Docker archive decoding missing"
[[ -n $(find "$destination" -type f -name '*.dump' -print -quit) ]] || fail "complete Docker archive missing"
if grep -Fq -- "$test_password" "$output"; then fail "Docker backup printed a password"; fi

reset_log
expect_failure "Docker authentication failure" "BASBAR_BACKUP_PASSWORD=$test_password" \
  BACKUP_MOCK_MODE=auth bash "$script" --backend docker --backup-dir "$scratch/docker-failure"
grep -Fxq 'docker psql invoked' "$mock_log" || fail "Docker auth failure did not reach psql"
assert_no_invocation 'docker pg_dump'
assert_empty_destination "$scratch/docker-failure"

reset_log
expect_failure "remote Docker address" "BASBAR_BACKUP_PASSWORD=$test_password" \
  BASBAR_BACKUP_DOCKER_SOCKET=tcp://192.0.2.1:2376 bash "$script" --backend docker --preflight
assert_no_invocation 'docker psql'
assert_no_invocation 'docker pg_dump'

printf 'PASS PostgreSQL 17 tool check, allowlist, credential handling, preflight, cleanup and archive verification\n'
