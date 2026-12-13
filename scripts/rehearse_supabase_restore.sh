#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

archive_dir=
image=postgres:17
scratch_mb=1024
container_id=
docker_socket=${BASBAR_BACKUP_DOCKER_SOCKET:-/var/run/docker.sock}

while (($#)); do
  case "$1" in
    --archive-dir|--image|--scratch-mb)
      (($# >= 2)) || fail 'Seçeneğin değeri eksik.'
      case "$1" in
        --archive-dir) archive_dir=$2 ;;
        --image) image=$2 ;;
        --scratch-mb) scratch_mb=$2 ;;
      esac
      shift 2 ;;
    --help|-h)
      printf '%s\n' 'Kullanım: rehearse_supabase_restore.sh --archive-dir DİZİN [--image postgres:17] [--scratch-mb 1024]'
      exit 0 ;;
    *) fail 'Bilinmeyen seçenek. Kullanım için --help çalıştırın.' ;;
  esac
done

[[ "$image" == postgres:17 ||
   "$image" =~ ^(supabase/postgres|public\.ecr\.aws/supabase/postgres)@sha256:[0-9a-f]{64}$ ]] ||
  fail 'Yalnız postgres:17 veya özeti sabitlenmiş resmî Supabase PostgreSQL imajı desteklenir.'
initdb_locale=(--locale=C)
if [[ "$image" != postgres:17 ]]; then
  # This is the database locale read from the BAŞBAR production catalog.
  initdb_locale=(--locale-provider=icu --icu-locale=en-US --locale=en_US.UTF-8)
fi
[[ "$scratch_mb" =~ ^[1-9][0-9]{2,3}$ ]] &&
  ((scratch_mb >= 256 && scratch_mb <= 8192)) ||
  fail 'Geçici alan 256 ile 8192 MiB arasında olmalı.'
[[ -n "$archive_dir" && -d "$archive_dir" && ! -L "$archive_dir" ]] ||
  fail 'Yedeğin özel arşiv dizini gerekli.'
archive_dir=$(realpath -e -- "$archive_dir") || fail 'Arşiv dizini çözülemedi.'
[[ -O "$archive_dir" && "$(stat -c '%a' -- "$archive_dir")" == 700 ]] ||
  fail 'Arşiv dizini kullanıcıya ait ve 0700 izinli olmalı.'
command -v git >/dev/null || fail 'Arşiv dizininin güvenli konumu için Git gerekli.'
if env -i "PATH=$PATH" GIT_DISCOVERY_ACROSS_FILESYSTEM=1 \
    git -C "$archive_dir" rev-parse --git-dir >/dev/null 2>&1; then
  fail 'Git çalışma ağacından arşiv yüklenemez.'
fi

archive=$archive_dir/database.dump
manifest=$archive_dir/SHA256SUMS
scope=$archive_dir/BACKUP_SCOPE.txt
for artifact in "$archive" "$manifest" "$scope"; do
  [[ -f "$artifact" && ! -L "$artifact" && -O "$artifact" &&
     "$(stat -c '%a' -- "$artifact")" == 600 ]] ||
    fail 'Arşiv, manifest ve kapsam dosyaları kullanıcıya ait normal 0600 dosyalar olmalı.'
done
[[ -s "$archive" && "$(stat -c '%s' -- "$manifest")" -le 128 &&
   "$(stat -c '%s' -- "$scope")" -le 8192 ]] ||
  fail 'Arşiv veya doğrulama dosyaları geçersiz.'

mapfile -t manifests <"$manifest"
(("${#manifests[@]}" == 1)) || fail 'Arşiv manifestinde tek dosya olmalı.'
manifest_pattern='^([0-9a-f]{64})  database\.dump$'
[[ "${manifests[0]}" =~ $manifest_pattern ]] ||
  fail 'Arşiv manifesti beklenen biçimde değil.'
expected_sha=${BASH_REMATCH[1]}
bytes=$(stat -c '%s' -- "$archive")
grep -Fxq 'project=hpsyrxealsizqrxyjuoc' "$scope" &&
  grep -Fxq 'database=postgres' "$scope" &&
  grep -Fxq 'format=postgresql-custom' "$scope" &&
  grep -Fxq 'verification=archive-list-full-decode-sha256' "$scope" &&
  grep -Fxq "bytes=$bytes" "$scope" &&
  grep -Eq '^pg_dump=pg_dump \(PostgreSQL\) 17([.[:space:]]|$)' "$scope" ||
  fail 'Kapsam dosyası beklenen BAŞBAR PostgreSQL 17 arşiviyle eşleşmiyor.'

check_digest() {
  local checksum
  checksum=$(sha256sum <"$archive") &&
    [[ "${checksum%% *}" == "$expected_sha" ]]
}
check_digest || fail 'Arşiv SHA-256 doğrulaması başarısız.'

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$docker_socket" "$@"
)

command -v docker >/dev/null && [[ "$docker_socket" == /* && -S "$docker_socket" ]] ||
  fail 'Güvenilir yerel Unix Docker soketi gerekli.'
image_details=$(docker_local image inspect --format \
  '{{.Id}}{{range $path, $volume := index .Config "Volumes"}}{{println}}{{print $path}}{{end}}' "$image" 2>/dev/null) ||
  fail 'Prova imajı yerel Docker ortamında hazır bulunmalı. Arşiv işlenirken imaj indirilmez.'
mapfile -t image_fields <<<"$image_details"
image_id=${image_fields[0]}
[[ "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]] || fail 'Yerel imaj kimliği doğrulanamadı.'
for volume in "${image_fields[@]:1}"; do
  case "$volume" in
    /var/lib/postgresql/data|/var/run/postgresql|/tmp) ;;
    *) fail 'İmaj geçici alan dışında bir Docker volume tanımlıyor.' ;;
  esac
done

cleanup() {
  if [[ -n "$container_id" ]]; then
    docker_local rm -f "$container_id" >/dev/null 2>&1 ||
      printf '%s\n' 'Geçici konteynerin temizlendiği doğrulanamadı.' >&2
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

if ! container_id=$(docker_local run --rm --detach --pull=never --network none \
    --no-healthcheck --read-only --cap-drop ALL --security-opt no-new-privileges --user postgres \
    --label com.basbar.purpose=rental-restore-drill --log-driver none \
    --tmpfs "/var/lib/postgresql/data:rw,nosuid,nodev,mode=1777,size=${scratch_mb}m" \
    --tmpfs /var/run/postgresql:rw,nosuid,nodev,mode=1777,size=16m \
    --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=64m \
    -e PGDATA=/var/lib/postgresql/data/pgdata \
    --entrypoint /bin/sh "$image_id" -eu -c '
      initdb --username=postgres --auth-local=trust --auth-host=reject \
        --encoding=UTF8 "$@" >/dev/null
      exec postgres -c listen_addresses= -c unix_socket_directories=/var/run/postgresql
    ' restore-init "${initdb_locale[@]}" 2>/dev/null); then
  fail 'Ağsız geçici PostgreSQL ortamı oluşturulamadı.'
fi
[[ "$container_id" =~ ^[0-9a-f]{64}$ ]] || {
  container_id=
  fail 'Geçici konteyner kimliği doğrulanamadı.'
}

ready=false
for ((attempt=0; attempt<40; attempt++)); do
  if docker_local exec "$container_id" pg_isready -q --host=/var/run/postgresql -U postgres -d postgres >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" == true ]] || fail 'Geçici PostgreSQL sunucusu hazır duruma gelmedi.'

sql() {
  local database=$1
  shift
  docker_local exec -i "$container_id" psql -X -A -t --no-password \
    --host=/var/run/postgresql -U postgres --dbname="$database" -v ON_ERROR_STOP=1 "$@"
}

version=$(sql postgres -c "SELECT current_setting('server_version_num');" 2>/dev/null) &&
  [[ "$version" =~ ^17[0-9]{4}$ ]] ||
  fail 'Geri yükleme hedefi PostgreSQL 17 değil.'
listeners=$(sql postgres -c 'SHOW listen_addresses;' 2>/dev/null) &&
  [[ -z "$listeners" ]] ||
  fail 'Geçici sunucunun ağ dinleyicisi kapalı değil.'

# RLS policy role names may appear even when owners and ACL entries are omitted.
# These local placeholders carry no passwords, memberships or extra privileges.
sql postgres >/dev/null 2>&1 <<'SQL' || fail 'Yerel prova rolleri hazırlanamadı.'
DO $roles$
DECLARE
    role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY[
        'anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin',
        'supabase_auth_admin', 'supabase_storage_admin', 'dashboard_user',
        'supabase_read_only_user', 'pgbouncer'
    ] LOOP
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
        END IF;
    END LOOP;
END
$roles$;
SQL

docker_local exec "$container_id" createdb --no-password --host=/var/run/postgresql -U postgres \
  --template=template0 basbar_restore_drill >/dev/null 2>&1 ||
  fail 'Boş prova veritabanı oluşturulamadı.'
if [[ "$image" != postgres:17 ]]; then
  database_locale=$(sql basbar_restore_drill -c \
    "SELECT datlocprovider, datlocale, datcollate, datctype, pg_encoding_to_char(encoding)
       FROM pg_database WHERE datname = current_database();" 2>/dev/null) &&
    [[ "$database_locale" == 'i|en-US|en_US.UTF-8|en_US.UTF-8|UTF8' ]] ||
    fail 'Supabase prova veritabanı üretimin ICU yerel ayarıyla eşleşmiyor.'
fi
docker_local exec -i "$container_id" pg_restore --no-password --host=/var/run/postgresql -U postgres \
  --dbname=basbar_restore_drill --no-owner --no-acl --exit-on-error --single-transaction \
  <"$archive" >/dev/null 2>&1 ||
  fail 'Geri yükleme tamamlanmadı. PostgreSQL uzantıları, platform rolleri ve geçici alan uyumunu inceleyin. Yayın kapısı kapalı.'

rental_checks=$(cat <<'SQL'
SELECT NOT EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
        'companies', 'company_memberships', 'properties', 'tenants',
        'lease_contracts', 'rent_accruals', 'rent_collections',
        'rent_collection_allocations', 'rent_increases', 'audit_logs'
    ]) names(name)
    LEFT JOIN pg_class c ON c.oid = to_regclass(format('public.%I', names.name))
    WHERE c.oid IS NULL OR c.relkind <> 'r' OR NOT c.relrowsecurity
)
AND NOT EXISTS (
    SELECT FROM public.lease_contracts l
    WHERE NOT EXISTS (
        SELECT FROM public.properties p WHERE p.id = l.property_id AND p.company_id = l.company_id
    ) OR NOT EXISTS (
        SELECT FROM public.tenants t WHERE t.id = l.tenant_id AND t.company_id = l.company_id
    )
)
AND NOT EXISTS (
    SELECT FROM public.rent_accruals a
    WHERE NOT EXISTS (
        SELECT FROM public.lease_contracts l WHERE l.id = a.lease_id AND l.company_id = a.company_id
    )
)
AND NOT EXISTS (
    SELECT FROM public.rent_collections p
    WHERE NOT EXISTS (
        SELECT FROM public.lease_contracts l WHERE l.id = p.lease_id AND l.company_id = p.company_id
    )
)
AND NOT EXISTS (
    SELECT FROM public.rent_collection_allocations a
    WHERE NOT EXISTS (
        SELECT FROM public.rent_accruals b
        WHERE b.id = a.accrual_id AND b.company_id = a.company_id
          AND b.lease_id = a.lease_id AND b.currency = a.currency
    ) OR NOT EXISTS (
        SELECT FROM public.rent_collections p
        WHERE p.id = a.collection_id AND p.company_id = a.company_id
          AND p.lease_id = a.lease_id AND p.currency = a.currency
    )
)
AND NOT EXISTS (
    SELECT FROM public.rent_increases i
    WHERE NOT EXISTS (
        SELECT FROM public.lease_contracts l WHERE l.id = i.lease_id AND l.company_id = i.company_id
    )
);
SQL
)
result=$(sql basbar_restore_drill -c "$rental_checks" 2>/dev/null) &&
  [[ "$result" == t ]] ||
  fail 'Geri yüklenen kira tabloları, RLS veya şirket bağlantıları doğrulanamadı.'
check_digest || fail 'Prova sırasında kaynak arşivin SHA-256 değeri değişti.'
docker_local rm -f "$container_id" >/dev/null 2>&1 ||
  fail 'Geçici konteyner kaldırma doğrulanamadı.'
container_id=
printf 'RESTORE_DRILL_PASSED: PostgreSQL %s, yerel ağsız geri yükleme, kira şeması, RLS ve şirket bağlantıları doğrulandı.\n' "$version"
