#!/usr/bin/env bash
# Encrypt a verified BAŞBAR production backup for secure off-Codespaces storage.
# Never uploads data or writes a passphrase to Git, arguments or a file.
set +x
set -Eeuo pipefail
umask 077

fail() { printf 'HATA: %s\n' "$*" >&2; exit 1; }
usage() {
  printf 'Kullanım: %s --archive-dir DIZIN [--password-fd N]\n' "$0"
}
archive_dir=
password_fd=
while (($#)); do
  case "$1" in
    --archive-dir|--password-fd)
      (($# >= 2)) || fail 'Seçeneğin değeri eksik.'
      case "$1" in
        --archive-dir) archive_dir=$2 ;;
        --password-fd) password_fd=$2 ;;
      esac
      shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) usage; fail 'Bilinmeyen seçenek.' ;;
  esac
done

[[ -n "$archive_dir" && -d "$archive_dir" && ! -L "$archive_dir" ]] ||
  fail 'Arşiv dizini gerekli.'
[[ -z "$password_fd" || "$password_fd" =~ ^([3-9]|[1-9][0-9]+)$ ]] ||
  fail 'Parola tanıtıcısı 3 veya daha büyük olmalı.'
command -v gpg >/dev/null || fail 'gpg kurulu değil.'
command -v tar >/dev/null || fail 'tar kurulu değil.'
command -v sha256sum >/dev/null || fail 'sha256sum kurulu değil.'
command -v realpath >/dev/null || fail 'realpath kurulu değil.'

archive_dir=$(realpath -e -- "$archive_dir")
parent=$(dirname -- "$archive_dir")
base=$(basename -- "$archive_dir")
[[ "$base" == basbar-prod-* && "$base" != *$'\n'* ]] ||
  fail 'BAŞBAR üretim arşiv dizini adı beklenenden farklı.'
[[ -O "$archive_dir" && "$(stat -c '%a' "$archive_dir")" == 700 ]] ||
  fail 'Arşiv dizini kullanıcıya ait ve 0700 izinli olmalı.'
[[ -O "$parent" && "$(stat -c '%a' "$parent")" == 700 ]] ||
  fail 'Yedek üst dizini kullanıcıya ait ve 0700 izinli olmalı.'
for file in database.dump SHA256SUMS BACKUP_SCOPE.txt; do
  [[ -f "$archive_dir/$file" && ! -L "$archive_dir/$file" &&
     -O "$archive_dir/$file" && "$(stat -c '%a' "$archive_dir/$file")" == 600 ]] ||
    fail "Arşiv dosyası eksik veya izinleri güvensiz: $file"
done

grep -Fxq 'project=hpsyrxealsizqrxyjuoc' "$archive_dir/BACKUP_SCOPE.txt" ||
  fail 'Yanlış proje arşivi.'
grep -Fxq 'database=postgres' "$archive_dir/BACKUP_SCOPE.txt" ||
  fail 'Yanlış veritabanı arşivi.'
grep -Fxq 'format=postgresql-custom' "$archive_dir/BACKUP_SCOPE.txt" ||
  fail 'Beklenen özel arşiv biçimi bulunamadı.'
(cd -- "$archive_dir" && sha256sum --check --status SHA256SUMS) ||
  fail 'Orijinal yedeğin SHA-256 doğrulaması başarısız.'
manifest=$(cat -- "$archive_dir/SHA256SUMS")
[[ "$manifest" =~ ^([0-9a-f]{64})\ \ database\.dump$ ]] ||
  fail 'SHA256SUMS biçimi beklenenden farklı.'
expected_sha=${BASH_REMATCH[1]}

# Never write the *unencrypted* tarball: stream its contents directly to GPG.
encrypted=$parent/$base.tar.gpg
[[ ! -e "$encrypted" && ! -L "$encrypted" ]] ||
  fail 'Şifreli yedek zaten mevcut. Üzerine yazılmadı.'
partial=$(mktemp "$parent/.${base}.XXXXXX.partial") ||
  fail 'Geçici şifreli dosya oluşturulamadı.'
password=
cleanup() {
  unset password confirm
  [[ -z "${partial-}" || ! -e "$partial" ]] || rm -f -- "$partial"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

if [[ -n "$password_fd" ]]; then
  IFS= read -r -u "$password_fd" password ||
    fail 'Güvenli parola tanıtıcısı okunamadı.'
else
  [[ -t 0 ]] || fail 'İnteraktif terminal veya güvenli --password-fd gerekli.'
  IFS= read -r -s -p 'Yeni YEDEK şifresi (en az 16 karakter): ' password || fail 'Parola okunamadı.'
  printf '\n'
  IFS= read -r -s -p 'Aynı YEDEK şifresini tekrar gir: ' confirm || fail 'Parola tekrarı okunamadı.'
  printf '\n'
  [[ "$password" == "$confirm" ]] || fail 'İki şifre eşleşmiyor.'
  unset confirm
fi
[[ "${#password}" -ge 16 && "$password" != *$'\r'* && "$password" != *$'\n'* ]] ||
  fail 'Yedek şifresi en az 16 karakter olmalı.'

# Passphrase travels through private FD 3, independently of tar's stdin.
tar -C "$parent" -cf - -- "$base" |
  gpg --batch --yes --quiet --no-tty --pinentry-mode loopback --no-symkey-cache \
    --passphrase-fd 3 --symmetric --cipher-algo AES256 \
    --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 \
    --output "$partial" 3<<<"$password" ||
  fail 'Şifreleme başarısız oldu.'

# Decrypt only in memory; compare the recovered archive's digest to the
# verified source. Never write recovered sensitive rows to disk or stdout.
restored_hash=$(
  gpg --batch --quiet --no-tty --pinentry-mode loopback --no-symkey-cache \
    --passphrase-fd 3 --decrypt "$partial" 3<<<"$password" |
    tar -xOf - -- "$base/database.dump" |
    sha256sum
) || fail 'Şifreli dosya çözülemedi veya içindeki arşiv okunamadı.'
[[ "${restored_hash%% *}" == "$expected_sha" ]] ||
  fail 'Şifreli yedeğin açıldıktan sonraki bütünlük kontrolü başarısız.'
unset password
chmod 600 "$partial"
mv -T --no-clobber -- "$partial" "$encrypted" ||
  fail 'Şifreli yedek son adına taşınamadı.'
[[ ! -e "$partial" && -s "$encrypted" ]] ||
  fail 'Şifreli yedek dosyası son konumunda doğrulanamadı.'
partial=
printf 'ENCRYPTED_BACKUP_VERIFIED\nDosya: %s\nBoyut: %s bayt\n' \
  "$encrypted" "$(stat -c '%s' "$encrypted")"
printf 'Kaynak veritabanı arşivi değiştirilmedi. Şifreli dosyayı Codespaces dışına indirin.\n'
