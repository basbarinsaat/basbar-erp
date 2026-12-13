#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
script="$script_dir/rehearse_supabase_restore.sh"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

mock_bin="$scratch/bin"
mock_socket="$scratch/docker.sock"
mock_log="$scratch/docker.log"
output="$scratch/output"
fixture="$scratch/fixture"
payload='PGDMP synthetic rent archive payload'
diagnostic='SYNTHETIC PRIVATE RESTORE DIAGNOSTIC'

fail() {
  printf 'FAIL %s\n' "$1" >&2
  exit 1
}

mkdir -p -- "$mock_bin" "$fixture"
python3 - "$mock_socket" <<'PY_SOCKET'
import socket
import sys

with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as endpoint:
    endpoint.bind(sys.argv[1])
PY_SOCKET

cat > "$mock_bin/docker" <<'MOCK_DOCKER'
#!/usr/bin/env bash
set -Eeuo pipefail

printf 'docker invoked\n' >> "$RESTORE_MOCK_LOG"
[[ ${1-} == --host && ${2-} == "unix://$RESTORE_MOCK_SOCKET" ]] || exit 20
[[ -z ${DOCKER_HOST-} && -z ${DOCKER_CONTEXT-} &&
   -z ${DOCKER_TLS_VERIFY-} && -z ${DOCKER_CERT_PATH-} ]] || exit 21
shift 2

container_id=abababababababababababababababababababababababababababababababab
image_id=sha256:cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd

case ${1-} in
  image)
    [[ $# -eq 5 && ${2-} == inspect && ${3-} == --format && ${5-} == postgres:17 ]] || exit 22
    printf 'image inspect\n' >> "$RESTORE_MOCK_LOG"
    [[ $RESTORE_MOCK_MODE != image_missing ]] || exit 23
    printf '%s\n' "$image_id" /var/lib/postgresql/data
    if [[ $RESTORE_MOCK_MODE == image_unexpected_volume ]]; then printf '%s\n' /opt/other; fi
    ;;
  run)
    shift
    options=()
    while (($#)) && [[ $1 != postgres:17 && $1 != sha256:* ]]; do
      options+=("$1")
      shift
    done
    [[ ${1-} == "$image_id" ]] || exit 24
    options_text=" ${options[*]} "
    [[ $options_text != *' PATH='* ]] || exit 48
    [[ $options_text == *' --network none '* || $options_text == *' --network=none '* ]] || exit 25
    [[ $options_text == *' --pull never '* || $options_text == *' --pull=never '* ]] || exit 26
    [[ $options_text == *' --tmpfs '* || $options_text == *' --mount type=tmpfs,'* ]] || exit 27
    [[ $options_text == *' --read-only '* ]] || exit 28
    [[ $options_text == *' --rm '* && ( $options_text == *' -d '* || $options_text == *' --detach '* ) ]] || exit 29
    [[ $options_text == *' --log-driver none '* &&
       $options_text == *' --no-healthcheck '* &&
       $options_text == *' --cap-drop ALL '* &&
       $options_text == *' --security-opt no-new-privileges '* &&
       $options_text == *' --user postgres '* &&
       $options_text == *' --entrypoint /bin/sh '* ]] || exit 39
    for arg in "${options[@]}"; do
      case "$arg" in
        --publish*|--volume*|--privileged|--add-host*|--link*|--network-alias*|-p|-P|-v) exit 30 ;;
      esac
    done
    if [[ $options_text == *' type=bind,'* || $options_text == *' type=volume,'* ]]; then exit 31; fi
    [[ "$*" == *initdb* && "$*" == *'--auth-local=trust --auth-host=reject'* &&
       "$*" == *'--encoding=UTF8 --locale=C '* &&
       "$*" == *'exec postgres -c listen_addresses= -c unix_socket_directories=/var/run/postgresql'* ]] || exit 40
    printf 'run isolated\n' >> "$RESTORE_MOCK_LOG"
    printf '%s\n' "$container_id"
    ;;
  exec)
    shift
    interactive=false
    if [[ ${1-} == -i || ${1-} == --interactive ]]; then
      interactive=true
      shift
    fi
    [[ ${1-} == "$container_id" ]] || exit 41
    command_name=$2
    shift 2
    args=" $* "
    if [[ $command_name != sh ]]; then
      [[ $args == *' --host=/var/run/postgresql '* ||
         $args == *' -h /var/run/postgresql '* ]] || exit 42
    fi
    case "$command_name" in
      sh)
        [[ $args == *'/proc/1/comm'* && $args == *postgres* ]] || exit 43
        printf 'check final PostgreSQL process\n' >> "$RESTORE_MOCK_LOG"
        ;;
      pg_isready)
        printf 'pg_isready\n' >> "$RESTORE_MOCK_LOG"
        ;;
      createdb)
        [[ $args == *' basbar_restore_drill '* && $args == *' --template=template0 '* &&
           $args == *' --no-password '* ]] || exit 38
        printf 'create empty database\n' >> "$RESTORE_MOCK_LOG"
        ;;
      psql)
        [[ $args == *' --no-password '* && $args == *' -v ON_ERROR_STOP=1 '* ]] || exit 44
        if [[ $args == *' --dbname=basbar_restore_drill '* && $args == *' -c '* ]]; then
          [[ $args == *relrowsecurity* && $args == *company_id* && $args == *rent_collection_allocations* ]] || exit 45
          printf 'psql restored schema\n' >> "$RESTORE_MOCK_LOG"
          if [[ $RESTORE_MOCK_MODE == schema_invalid ]]; then printf 'f\n'; else printf 't\n'; fi
        elif [[ $args == *listen_addresses* ]]; then
          printf 'psql socket only\n' >> "$RESTORE_MOCK_LOG"
          if [[ $RESTORE_MOCK_MODE == listener_open ]]; then printf '*\n'; fi
        elif [[ $args == *server_version_num* ]]; then
          printf 'psql version\n' >> "$RESTORE_MOCK_LOG"
          if [[ $RESTORE_MOCK_MODE == server16 ]]; then printf '160012\n'; else printf '170012\n'; fi
        elif [[ $interactive == true && $args == *' --dbname=postgres '* && $args != *' -c '* ]]; then
          role_sql=$(cat)
          [[ $role_sql == *'CREATE ROLE %I NOLOGIN'* && $role_sql == *"'authenticated'"* ]] || exit 46
          printf 'psql prepare roles\n' >> "$RESTORE_MOCK_LOG"
        else
          exit 47
        fi
        ;;
      pg_restore)
        archive=$(cat)
        [[ $archive == "$RESTORE_MOCK_PAYLOAD" ]] || exit 32
        [[ $args == *' --single-transaction '* && $args == *' --exit-on-error '* &&
           $args == *' --no-owner '* && $args == *' --no-acl '* &&
           $args == *' --no-password '* && $args == *' --dbname=basbar_restore_drill '* ]] || exit 33
        [[ $interactive == true ]] || exit 34
        printf 'pg_restore rehearsal\n' >> "$RESTORE_MOCK_LOG"
        if [[ $RESTORE_MOCK_MODE == restore_error ]]; then
          printf '%s\n' "$RESTORE_MOCK_DIAGNOSTIC" >&2
          exit 1
        fi
        ;;
      *) exit 35 ;;
    esac
    ;;
  rm)
    [[ $# -eq 3 && ( ${2-} == -f || ${2-} == --force ) && ${3-} == "$container_id" ]] || exit 36
    if [[ $RESTORE_MOCK_MODE == cleanup_error ]]; then
      printf 'container cleanup failed\n' >> "$RESTORE_MOCK_LOG"
      exit 1
    fi
    printf 'container cleaned\n' >> "$RESTORE_MOCK_LOG"
    ;;
  *) exit 37 ;;
esac
MOCK_DOCKER
chmod 700 "$mock_bin/docker"

new_archive() {
  local dir=$1
  mkdir -p -- "$dir"
  chmod 700 "$dir"
  printf '%s\n' "$payload" > "$dir/database.dump"
  (cd -- "$dir" && sha256sum database.dump > SHA256SUMS)
  cat > "$dir/BACKUP_SCOPE.txt" <<SCOPE
created_at_utc=20261212T000000Z
project=hpsyrxealsizqrxyjuoc
database=postgres
bytes=$(stat -c '%s' "$dir/database.dump")
pg_dump=pg_dump (PostgreSQL) 17.12
format=postgresql-custom
acl=omitted
restore_owner=omit_with_pg_restore_no_owner
verification=archive-list-full-decode-sha256
restore_drill=not_performed
SCOPE
  chmod 600 "$dir/database.dump" "$dir/SHA256SUMS" "$dir/BACKUP_SCOPE.txt"
}

run_restore() {
  local mode=$1
  shift
  : > "$mock_log"
  env -i \
    "PATH=$mock_bin:$PATH" "LC_ALL=C" \
    "BASBAR_BACKUP_DOCKER_SOCKET=$mock_socket" \
    DOCKER_HOST=tcp://192.0.2.1:2376 DOCKER_CONTEXT=remote DOCKER_TLS_VERIFY=1 DOCKER_CERT_PATH=/invalid \
    "RESTORE_MOCK_LOG=$mock_log" "RESTORE_MOCK_SOCKET=$mock_socket" \
    "RESTORE_MOCK_MODE=$mode" "RESTORE_MOCK_PAYLOAD=$payload" "RESTORE_MOCK_DIAGNOSTIC=$diagnostic" \
    bash "$script" "$@" </dev/null > "$output" 2>&1
}

reject_before_docker() {
  local label=$1
  shift
  if run_restore ok "$@"; then fail "$label should fail"; fi
  [[ ! -s "$mock_log" ]] || fail "$label unexpectedly invoked Docker"
}

assert_event() {
  grep -Fxq -- "$1" "$mock_log" || fail "missing mock event: $1"
}

new_archive "$fixture"
run_restore ok --archive-dir "$fixture" --image postgres:17 --scratch-mb 256 ||
  fail "valid archive rejected: $(cat "$output")"
assert_event 'image inspect'
assert_event 'run isolated'
assert_event 'check final PostgreSQL process'
assert_event 'pg_isready'
assert_event 'psql version'
assert_event 'psql socket only'
assert_event 'psql prepare roles'
assert_event 'create empty database'
assert_event 'pg_restore rehearsal'
assert_event 'psql restored schema'
assert_event 'container cleaned'
grep -q '^RESTORE_DRILL_PASSED:' "$output" || fail 'successful restore did not report completion'

for mode in restore_error schema_invalid server16 listener_open; do
  if run_restore "$mode" --archive-dir "$fixture"; then fail "$mode should fail"; fi
  assert_event 'run isolated'
  assert_event 'container cleaned'
  if grep -q '^RESTORE_DRILL_PASSED:' "$output"; then fail "$mode reported completion"; fi
  if grep -Fq -- "$diagnostic" "$output"; then fail "$mode returned a private restore diagnostic"; fi
  if [[ $mode == server16 || $mode == listener_open ]] &&
    grep -Fxq -- 'pg_restore rehearsal' "$mock_log"; then
    fail "$mode allowed a restore"
  fi
done

if run_restore cleanup_error --archive-dir "$fixture"; then fail 'failed cleanup should fail'; fi
assert_event 'pg_restore rehearsal'
assert_event 'container cleanup failed'
if grep -q '^RESTORE_DRILL_PASSED:' "$output"; then fail 'failed cleanup reported completion'; fi

for mode in image_missing image_unexpected_volume; do
  if run_restore "$mode" --archive-dir "$fixture"; then fail "$mode should fail"; fi
  assert_event 'image inspect'
  if grep -Fxq -- 'run isolated' "$mock_log"; then fail "$mode started a container"; fi
done

tampered="$scratch/tampered"
new_archive "$tampered"
printf '%s\n' "${payload/synthetic/incorrect}" > "$tampered/database.dump"
reject_before_docker 'bad archive checksum' --archive-dir "$tampered"

wrong_project="$scratch/wrong-project"
new_archive "$wrong_project"
sed -i 's/^project=.*/project=vfdrmkxttwtolotxjcso/' "$wrong_project/BACKUP_SCOPE.txt"
reject_before_docker 'wrong Supabase project' --archive-dir "$wrong_project"

wrong_source_major="$scratch/wrong-source-major"
new_archive "$wrong_source_major"
sed -i 's/(PostgreSQL) 17.12/(PostgreSQL) 16.12/' "$wrong_source_major/BACKUP_SCOPE.txt"
reject_before_docker 'wrong archive PostgreSQL major' --archive-dir "$wrong_source_major"

wrong_bytes="$scratch/wrong-bytes"
new_archive "$wrong_bytes"
sed -i 's/^bytes=.*/bytes=1/' "$wrong_bytes/BACKUP_SCOPE.txt"
reject_before_docker 'wrong declared archive size' --archive-dir "$wrong_bytes"

unsafe_permissions="$scratch/unsafe-permissions"
new_archive "$unsafe_permissions"
chmod 644 "$unsafe_permissions/database.dump"
reject_before_docker 'world-readable archive' --archive-dir "$unsafe_permissions"
chmod 600 "$unsafe_permissions/database.dump"
chmod 755 "$unsafe_permissions"
reject_before_docker 'non-private directory' --archive-dir "$unsafe_permissions"

symlink_file="$scratch/symlink-file"
new_archive "$symlink_file"
mv -- "$symlink_file/database.dump" "$scratch/target.dump"
ln -s "$scratch/target.dump" "$symlink_file/database.dump"
reject_before_docker 'symlink archive' --archive-dir "$symlink_file"

ln -s "$fixture" "$scratch/symlink-dir"
reject_before_docker 'symlink directory' --archive-dir "$scratch/symlink-dir"

bad_manifest="$scratch/bad-manifest"
new_archive "$bad_manifest"
sed -i 's/database\.dump$/..\/target.dump/' "$bad_manifest/SHA256SUMS"
reject_before_docker 'manifest path traversal' --archive-dir "$bad_manifest"

inside_git="$scratch/another-repo"
git init -q "$inside_git"
new_archive "$inside_git/archive"
reject_before_docker 'archive in another Git repository' --archive-dir "$inside_git/archive"

reject_before_docker 'arbitrary Docker image' --archive-dir "$fixture" --image unsafe.example/collector:17
reject_before_docker 'invalid scratch size' --archive-dir "$fixture" --scratch-mb bad

printf 'PASS isolated PostgreSQL restore rehearsal, archive guards and cleanup\n'
