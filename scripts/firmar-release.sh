#!/usr/bin/env bash
# Firma el APK release con rotación de clave (ver docs/firma-android.md).
# Android 6-8.1 ve la clave antigua; Android 9 o superior, la nueva.
# Uso: firmar-release.sh <apk sin firmar> <apk firmado>
# Falla sin dejar APK si falta un dato o los certificados no son los esperados.
set -euo pipefail

for v in OLD_KS OLD_KS_PASS OLD_KEY_ALIAS OLD_KEY_PASS NEW_KS NEW_KS_PASS NEW_KEY_ALIAS NEW_KEY_PASS \
  LINEAGE OLD_CERT_SHA256 NEW_CERT_SHA256 APKSIGNER; do
  if [ -z "${!v:-}" ]; then
    echo "Falta $v: no se firma" >&2
    exit 1
  fi
done
export OLD_KS_PASS OLD_KEY_PASS NEW_KS_PASS NEW_KEY_PASS

in=$1
out=$2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

"$APKSIGNER" sign --out "$tmp/firmado.apk" --lineage "$LINEAGE" --rotation-min-sdk-version 28 \
  --ks "$OLD_KS" --ks-key-alias "$OLD_KEY_ALIAS" --ks-pass env:OLD_KS_PASS --key-pass env:OLD_KEY_PASS \
  --next-signer --ks "$NEW_KS" --ks-key-alias "$NEW_KEY_ALIAS" --ks-pass env:NEW_KS_PASS --key-pass env:NEW_KEY_PASS \
  "$in"

cert() {
  "$APKSIGNER" verify --print-certs --min-sdk-version "$1" --max-sdk-version "$1" "$tmp/firmado.apk" |
    sed -n 's/^Signer.*certificate SHA-256 digest: //p' | head -n 1
}
norm() { printf '%s' "$1" | tr -d ': \n' | tr 'A-F' 'a-f'; }

for par in "27 $OLD_CERT_SHA256" "28 $NEW_CERT_SHA256"; do
  read -r api esperado <<< "$par"
  real=$(cert "$api")
  if [ "$real" != "$(norm "$esperado")" ]; then
    echo "En API $api firma $real y se esperaba $(norm "$esperado"): no se publica" >&2
    exit 1
  fi
done
mv "$tmp/firmado.apk" "$out"
echo "APK firmado y verificado: $out"
