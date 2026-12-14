#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077

readonly production_host=aws-1-eu-west-1.pooler.supabase.com
readonly production_port=5432
readonly production_user=postgres.hpsyrxealsizqrxyjuoc
readonly production_db=postgres
readonly pg_image=postgres:17

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'HELP'
Kullanım: backup_supabase_prod.sh [--check-tools | --preflight] [--backend auto|native|docker]
                                 [--backup-dir DİZİN] [--password-fd NUMARA] [--ca-cert DOSYA]
--check-tools  Proje hedefini ve PostgreSQL 17 araçlarını denetler. Bağlanmaz.
--preflight    Parola ve sunucu kimliğini salt okunur SELECT ile doğrular.
--ca-cert      Supabase Dashboard > Database > Settings > SSL Configuration
               bölümünden indirilen resmî CA sertifikasının yerel dosya yolu.
               Varsayılan: $HOME/basbar-private-certs/prod-ca-2021.crt.
Varsayılan     Ön doğrulama sonrası özel bir dizine doğrulanmış mantıksal arşiv yazar.
Parola         Gizli terminal girişi, --password-fd veya secret manager tarafından
               sağlanan BASBAR_BACKUP_PASSWORD değişkeni. CLI argümanı kullanmayın.
HELP
}

mode=backup
backend=auto
backup_dir=
password_fd=
ca_cert=${BASBAR_BACKUP_CA_CERT-}
unset BASBAR_BACKUP_CA_CERT
partial_dir=
unset backup_password
backup_password=${BASBAR_BACKUP_PASSWORD-}
unset BASBAR_BACKUP_PASSWORD

while (($#)); do
  case "$1" in
    --check-tools|--preflight)
      [[ "$mode" == backup ]] || fail 'Tek bir çalışma kipi seçin.'
      mode=${1#--}
      shift ;;
    --backend|--backup-dir|--password-fd|--ca-cert)
      (($# >= 2)) || fail 'Seçeneğin değeri eksik.'
      case "$1" in
        --backend) backend=$2 ;;
        --backup-dir) backup_dir=$2 ;;
        --password-fd) password_fd=$2 ;;
        --ca-cert) ca_cert=$2 ;;
      esac
      shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) fail 'Bilinmeyen seçenek. Kullanım için --help çalıştırın.' ;;
  esac
done

[[ "$backend" == auto || "$backend" == native || "$backend" == docker ]] ||
  fail 'Geçersiz PostgreSQL araç seçimi.'
[[ -z "$password_fd" || "$password_fd" =~ ^([3-9]|[1-9][0-9]+)$ ]] ||
  fail 'Parola dosya tanıtıcısı 3 veya daha büyük bir sayı olmalı.'
[[ -z "$password_fd" || -z "$backup_password" ]] ||
  fail 'Parola için tek bir güvenli kaynak kullanın.'

[[ "${PGHOST-$production_host}" == "$production_host" &&
   "${PGPORT-$production_port}" == "$production_port" &&
   "${PGUSER-$production_user}" == "$production_user" &&
   "${PGDATABASE-$production_db}" == "$production_db" ]] ||
  fail 'Hedef reddedildi. Yalnız BAŞBAR üretiminin sabit Supabase session pooler hedefi desteklenir.'

# Do not inherit alternate hosts, service files, options or libpq credentials.
while IFS= read -r name; do
  case "$name" in PG*) unset "$name" ;; esac
done < <(compgen -e)

cleanup() {
  unset backup_password escaped_password
  if [[ -n "$partial_dir" && -d "$partial_dir" ]]; then
    rm -rf -- "$partial_dir"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

version_is_17() {
  [[ "$1" =~ PostgreSQL\)\ 17([.[:space:]]|$) ]]
}

check_native() {
  local tool version
  for tool in psql pg_dump pg_restore; do
    command -v "$tool" >/dev/null || return 1
    version=$("$tool" --version 2>/dev/null) || return 1
    version_is_17 "$version" || return 1
    if [[ "$tool" == pg_dump ]]; then dump_version=$version; fi
  done
}

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$docker_socket" "$@"
)

check_docker() {
  local tool version
  command -v docker >/dev/null || return 1
  [[ "$docker_socket" == /* && -S "$docker_socket" ]] || return 1
  for tool in psql pg_dump pg_restore; do
    version=$(docker_local run --rm --network none "$pg_image" "$tool" --version 2>/dev/null) || return 1
    version_is_17 "$version" || return 1
    if [[ "$tool" == pg_dump ]]; then dump_version=$version; fi
  done
  return 0
}

docker_socket=${BASBAR_BACKUP_DOCKER_SOCKET:-/var/run/docker.sock}
dump_version=
if [[ "$backend" == native || "$backend" == auto ]] && check_native; then
  backend=native
elif [[ "$backend" != native ]] && check_docker; then
  backend=docker
else
  fail 'PostgreSQL 17 istemcileri doğrulanamadı. Yerel istemcileri veya Docker postgres:17 ve sistem CA paketini kontrol edin.'
fi
printf 'Hedef: %s:%s / %s / %s\nPostgreSQL araçları: %s (%s)\n' \
  "$production_host" "$production_port" "$production_user" "$production_db" "$backend" "$dump_version"
if [[ "$mode" == check-tools ]]; then exit 0; fi

# The shared Supabase pooler's root CA is not necessarily trusted by the
# operating-system certificate store. Refuse credential submission unless
# the operator supplied the official project CA; never weaken verify-full.
if [[ -z "$ca_cert" ]]; then
  [[ -n "${HOME-}" ]] || fail 'CA sertifika yolu için HOME bulunamadı.'
  ca_cert=$HOME/basbar-private-certs/prod-ca-2021.crt
fi
[[ -f "$ca_cert" && -r "$ca_cert" && -s "$ca_cert" ]] ||
  fail 'BLOCKED_ON_SUPABASE_CA: Proje CA sertifikası bulunamadı. Supabase Dashboard > Database > Settings > SSL Configuration bölümünden indirip --ca-cert DOSYA ile belirtin. Şifreyi sıfırlamayın.'
grep -q -- '-----BEGIN CERTIFICATE-----' "$ca_cert" ||
  fail 'BLOCKED_ON_SUPABASE_CA: Geçerli PEM sertifikası görünmüyor. Supabase CA dosyasını yeniden indirin.'

if [[ -n "$password_fd" ]]; then
  if ! { IFS= read -r -u "$password_fd" backup_password; } 2>/dev/null; then
    fail 'BLOCKED_ON_SECURE_PASSWORD_INPUT: Parola tanıtıcısından tek satır okunamadı.'
  fi
  exec {password_fd}<&-
elif [[ -z "$backup_password" ]]; then
  if [[ -t 0 ]]; then
    if ! IFS= read -r -s -p 'Üretim veritabanı parolası: ' backup_password; then
      printf '\n' >&2
      fail 'BLOCKED_ON_SECURE_PASSWORD_INPUT: Parola okunamadı.'
    fi
    printf '\n' >&2
  else
    if ! { exec {tty_fd}<>/dev/tty; } 2>/dev/null; then
      fail 'BLOCKED_ON_SECURE_PASSWORD_INPUT: Terminal yok. Güvenli tanıtıcı veya secret manager girişi gerekiyor.'
    fi
    if ! IFS= read -r -s -u "$tty_fd" -p 'Üretim veritabanı parolası: ' backup_password; then
      printf '\n' >&"$tty_fd"
      fail 'BLOCKED_ON_SECURE_PASSWORD_INPUT: Parola okunamadı.'
    fi
    printf '\n' >&"$tty_fd"
    exec {tty_fd}<&-
  fi
fi
[[ -n "$backup_password" && "$backup_password" != *$'\n'* && "$backup_password" != *$'\r'* ]] ||
  fail 'BLOCKED_ON_SECURE_PASSWORD_INPUT: Boş veya çok satırlı parola reddedildi.'

connection=(
  "--host=$production_host" "--port=$production_port"
  "--username=$production_user" "--dbname=$production_db" --no-password
)

# The Docker daemon gets no secret arguments, environment variables or host
# mounts. Only the client process reads its private password file in tmpfs.
database_client() {
  if [[ "$backend" == native ]]; then
    (
      export PGPASSWORD="$backup_password" PGPASSFILE=/dev/null
      export PGSSLMODE=verify-full PGSSLROOTCERT="$ca_cert" PGCONNECT_TIMEOUT=10
      exec "$@"
    )
    return
  fi

  local escaped_password
  escaped_password=${backup_password//\\/\\\\}
  escaped_password=${escaped_password//:/\\:}
  {
    printf '%s:%s:%s:%s:%s\n' \
      "$production_host" "$production_port" "$production_db" "$production_user" "$escaped_password"
    cat -- "$ca_cert"
  } | docker_local run --rm -i --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,mode=1777 \
    "$pg_image" sh -eu -c '
      umask 077
      tmp=$(mktemp -d /tmp/basbar-client.XXXXXX)
      trap "rm -rf -- \"$tmp\"" EXIT
      IFS= read -r passline
      printf "%s\n" "$passline" > "$tmp/pgpass"
      unset passline
      cat > "$tmp/roots.pem"
      test -s "$tmp/roots.pem"
      export PGPASSFILE="$tmp/pgpass" PGSSLROOTCERT="$tmp/roots.pem"
      export PGSSLMODE=verify-full PGCONNECT_TIMEOUT=10
      "$@"
    ' sh "$@"
}

if ! identity=$(database_client psql -X -A -t -v ON_ERROR_STOP=1 "${connection[@]}" \
    -c "SELECT current_database(), current_user, current_setting('server_version_num');" 2>&1); then
  case "$identity" in
    *"authentication failed"*|*"password is required"*|*"no password supplied"*)
      fail 'Bağlantı reddedildi. Üretim veritabanı parolasını güvenli kaynakta ve session pooler hedefini kontrol edin. Yedek başlatılmadı.' ;;
    *"certificate"*|*"SSL error"*)
      fail 'TLS doğrulaması başarısız. Supabase proje CA sertifikası, geçerlilik tarihi ve pooler hedefini kontrol edin. Şifreyi sıfırlamayın. Yedek başlatılmadı.' ;;
    *)
      fail 'Üretim bağlantısı doğrulanamadı. DNS, TCP 5432, Docker ağı ve session pooler erişimini kontrol edin. Yedek başlatılmadı.' ;;
  esac
fi
[[ "$identity" =~ ^postgres\|postgres\|17[0-9]{4}$ ]] ||
  fail 'Bağlanan PostgreSQL rolü, veritabanı veya sunucu sürümü beklenenden farklı. Yedek başlatılmadı.'
printf '%s\n' 'Salt okunur bağlantı doğrulandı: PostgreSQL 17, postgres veritabanı ve postgres sunucu rolü.'
if [[ "$mode" == preflight ]]; then exit 0; fi

for tool in realpath git dirname mktemp stat date sha256sum mv; do
  command -v "$tool" >/dev/null || fail 'Özel arşiv için gerekli yerel araçlar eksik.'
done
if [[ -z "$backup_dir" ]]; then
  [[ -n "${HOME-}" ]] || fail 'Varsayılan yedek yolu için HOME ayarlı olmalı.'
  backup_dir=$HOME/basbar-private-backups
fi
canonical_dir=$(realpath -m -- "$backup_dir") ||
  fail 'Yedek dizini çözülemedi.'
script_dir=$(dirname -- "${BASH_SOURCE[0]}")
repo_dir=$(git -C "$script_dir" rev-parse --show-toplevel 2>/dev/null) ||
  fail 'Yedek dizinini Git çalışma ağacından ayırmak için depo konumu belirlenemedi.'
[[ "$canonical_dir" != "$repo_dir" && "$canonical_dir" != "$repo_dir/"* ]] ||
  fail 'Yedek dizini Git deposunun dışında olmalı.'
ancestor=$canonical_dir
until [[ -d "$ancestor" || "$ancestor" == / ]]; do
  ancestor=${ancestor%/*}
  ancestor=${ancestor:-/}
done
if git -C "$ancestor" rev-parse --git-dir >/dev/null 2>&1; then
  fail 'Yedek dizini Git deposunun dışında olmalı.'
fi
mkdir -p -- "$canonical_dir" || fail 'Özel yedek dizini açılamadı.'
[[ "$(realpath -e -- "$canonical_dir")" == "$canonical_dir" &&
   -O "$canonical_dir" && "$(stat -c '%a' -- "$canonical_dir")" == 700 ]] ||
  fail 'Yedek dizini kullanıcıya ait ve 0700 izinli olmalı.'
if git -C "$canonical_dir" rev-parse --git-dir >/dev/null 2>&1; then
  fail 'Yedek dizini Git deposunun dışında olmalı.'
fi

stamp=$(date -u +%Y%m%dT%H%M%SZ)
partial_dir=$(mktemp -d "$canonical_dir/.basbar-prod-$stamp.XXXXXX.partial") ||
  fail 'Geçici arşiv dizini oluşturulamadı.'
archive=$partial_dir/database.dump.partial
if ! database_client pg_dump -Fc --no-owner --no-acl "${connection[@]}" >"$archive" 2>/dev/null; then
  fail 'pg_dump başarısız oldu. Geçici arşiv temizlenecek.'
fi
unset backup_password
[[ -s "$archive" ]] || fail 'pg_dump boş arşiv üretti. Geçici arşiv temizlenecek.'

verify_archive() {
  if [[ "$backend" == native ]]; then
    pg_restore "$@" <"$archive" >/dev/null 2>&1
  else
    docker_local run --rm -i --network none --read-only "$pg_image" pg_restore "$@" \
      <"$archive" >/dev/null 2>&1
  fi
}
verify_archive --list && verify_archive --file=/dev/null ||
  fail 'Arşiv PostgreSQL 17 ile okunamadı. Geçici arşiv temizlenecek.'

mv -- "$archive" "$partial_dir/database.dump"
bytes=$(stat -c '%s' -- "$partial_dir/database.dump")
(
  cd -- "$partial_dir"
  sha256sum database.dump > SHA256SUMS
  sha256sum --check --status SHA256SUMS
) || fail 'Arşiv SHA-256 kontrolü başarısız.'
printf 'created_at_utc=%s\nproject=hpsyrxealsizqrxyjuoc\ndatabase=postgres\nbytes=%s\npg_dump=%s\nformat=postgresql-custom\nacl=omitted\nrestore_owner=omit_with_pg_restore_no_owner\nverification=archive-list-full-decode-sha256\nrestore_drill=not_performed\n' \
  "$stamp" "$bytes" "$dump_version" > "$partial_dir/BACKUP_SCOPE.txt"
final_name=${partial_dir##*/}
final_dir=$canonical_dir/${final_name#.}
final_dir=${final_dir%.partial}
mv -T --no-clobber -- "$partial_dir" "$final_dir" ||
  fail 'Arşiv atomik olarak adlandırılamadı.'
[[ ! -d "$partial_dir" ]] || fail 'Arşiv hedef adı güvenle oluşturulamadı.'
partial_dir=
IFS=' ' read -r sha256 _ <"$final_dir/SHA256SUMS"
printf 'Arşiv: %s/database.dump\nBayt: %s\nSHA-256: %s\n' "$final_dir" "$bytes" "$sha256"
printf '%s\n' 'Arşiv okuma ve bütünlük kontrolleri geçti. Geri yükleme provası yapılmadı.'
