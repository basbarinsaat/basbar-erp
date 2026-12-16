#!/usr/bin/env bash
# No production data is used: all fixture files are synthetic and disposable.
set -Eeuo pipefail
umask 077
script=$(cd -- "$(dirname -- "$0")" && pwd -P)/encrypt_verified_backup.sh
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
command -v gpg >/dev/null || { echo "gpg missing" >&2; exit 1; }
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
fixture_passphrase='testing-only-passphrase-with-24-characters'
fixture="$scratch/basbar-prod-SYNTHETIC"
mkdir -m 700 "$fixture"
printf '%s\n' 'NONPRODUCTION TEST DUMP' >"$fixture/database.dump"
printf 'project=hpsyrxealsizqrxyjuoc\ndatabase=postgres\nformat=postgresql-custom\n' >"$fixture/BACKUP_SCOPE.txt"
(cd "$fixture" && sha256sum database.dump >SHA256SUMS)
chmod 600 "$fixture"/*
bash -n "$script"

# Passphrase never goes into process args, repository content or logs.
bash "$script" --archive-dir "$fixture" --password-fd 9 \
  9<<<"$fixture_passphrase" >"$scratch/output" 2>&1 ||
  { cat "$scratch/output"; fail 'valid synthetic encrypt/decrypt'; }
grep -Fq 'ENCRYPTED_BACKUP_VERIFIED' "$scratch/output" ||
  fail 'validation success message missing'
[[ -s "$fixture.tar.gpg" && "$(stat -c '%a' "$fixture.tar.gpg")" == 600 ]] ||
  fail 'encrypted file missing or permissions unsafe'
[[ "$(cat "$fixture/database.dump")" == 'NONPRODUCTION TEST DUMP' ]] ||
  fail 'source archive modified'
if grep -Fq "$fixture_passphrase" "$scratch/output"; then
  fail 'test passphrase leaked to output'
fi

before=$(sha256sum "$fixture.tar.gpg")
if bash "$script" --archive-dir "$fixture" --password-fd 9 \
  9<<<"$fixture_passphrase" >"$scratch/output" 2>&1; then
  fail 'overwrite was allowed'
fi
[[ "$before" == "$(sha256sum "$fixture.tar.gpg")" ]] ||
  fail 'existing encrypted backup overwritten'

second="$scratch/basbar-prod-BROKEN"
mkdir -m 700 "$second"
cp -p -- "$fixture/database.dump" "$fixture/SHA256SUMS" "$fixture/BACKUP_SCOPE.txt" "$second/"
printf 'tampered\n' >> "$second/database.dump"
if bash "$script" --archive-dir "$second" --password-fd 9 \
  9<<<"$fixture_passphrase" >"$scratch/output" 2>&1; then
  fail 'tampered source accepted'
fi
[[ ! -e "$second.tar.gpg" ]] || fail 'tampered source produced encrypted copy'
[[ -z "$(find "$scratch" -name '*.partial' -print -quit)" ]] ||
  fail 'partial files remain'
printf '%s\n' 'PASS GPG AES256 synthetic encryption, verified decryption, permissions, no overwrite and tamper denial.'
