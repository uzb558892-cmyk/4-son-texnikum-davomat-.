#!/usr/bin/env bash
# PWA -> imzolangan APK. jq kerak emas. Loyiha ildizida ishga tushiring: bash apk.sh
set -euo pipefail
umask 077

SITE="${SITE:-https://4-son-texnikum-davomat.vercel.app}"
API="${API:-https://pwabuilder-cloudapk.azurewebsites.net/generateAppPackage}"
PACKAGE_ID="${PACKAGE_ID:-uz.texnikum4.davomat}"
VERSION_CODE="${VERSION_CODE:-1}"
PUBLIC_DIR="${PUBLIC_DIR:-frontend/public}"
KEY_DIR="${KEY_DIR:-$HOME/davomat-key}"   # repodan tashqarida: GitHub'ga tushmasin

die() { echo "XATO: $*" >&2; exit 1; }

for c in curl unzip base64; do
  command -v "$c" >/dev/null 2>&1 || die "'$c' yo'q. Termux: pkg install curl unzip coreutils"
done
[ -d "$PUBLIC_DIR" ] || die "'$PUBLIC_DIR' topilmadi. Loyiha ildiziga o'ting."
for f in manifest.json logo.png; do
  curl -fsS -o /dev/null "$SITE/$f" || die "$SITE/$f ochilmadi"
done

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$KEY_DIR"
KS="$KEY_DIR/signing.keystore"
PASS_FILE="$KEY_DIR/password.txt"

if [ -f "$KS" ]; then
  [ -f "$PASS_FILE" ] || die "$PASS_FILE yo'q (kalit paroli)"
  PASS="$(cat "$PASS_FILE")"
  MODE="mine"
  FILE="\"data:application/octet-stream;base64,$(base64 < "$KS" | tr -d '\n')\""
else
  PASS="$(head -c 512 /dev/urandom | LC_ALL=C tr -dc 'A-Za-z0-9' | cut -c1-24)"
  printf '%s' "$PASS" > "$PASS_FILE"
  MODE="new"
  FILE="null"
fi

cat > "$TMP/req.json" <<JSON
{
  "packageId": "$PACKAGE_ID",
  "name": "4-son Texnikum Davomat",
  "launcherName": "Davomat",
  "appVersion": "1.0.$VERSION_CODE",
  "appVersionCode": $VERSION_CODE,
  "host": "$SITE",
  "startUrl": "/?t=4",
  "webManifestUrl": "$SITE/manifest.json",
  "iconUrl": "$SITE/logo.png",
  "maskableIconUrl": null,
  "monochromeIconUrl": null,
  "display": "standalone",
  "orientation": "default",
  "themeColor": "#0f172a",
  "themeColorDark": "#0f172a",
  "backgroundColor": "#ffffff",
  "navigationColor": "#0f172a",
  "navigationColorDark": "#0f172a",
  "navigationDividerColor": "#0f172a",
  "navigationDividerColorDark": "#0f172a",
  "fallbackType": "customtabs",
  "enableNotifications": false,
  "enableSiteSettingsShortcut": true,
  "isChromeOSOnly": false,
  "includeSourceCode": false,
  "splashScreenFadeOutDuration": 300,
  "additionalTrustedOrigins": [],
  "features": {},
  "shortcuts": [],
  "signingMode": "$MODE",
  "signing": {
    "file": $FILE,
    "alias": "davomat",
    "fullName": "Davomat Admin",
    "organization": "4-son Texnikum",
    "organizationalUnit": "IT",
    "countryCode": "UZ",
    "keyPassword": "$PASS",
    "storePassword": "$PASS"
  }
}
JSON

echo "APK yaratilmoqda (bir necha daqiqa olishi mumkin)..."
CODE="$(curl -sS --max-time 600 -o "$TMP/pkg.zip" -w '%{http_code}' \
  -H 'Content-Type: application/json' --data-binary @"$TMP/req.json" "$API")" \
  || die "Serverga ulanib bo'lmadi"
[ "$CODE" = "200" ] || die "Server $CODE qaytardi: $(head -c 600 "$TMP/pkg.zip")"

unzip -oq "$TMP/pkg.zip" -d "$TMP/out" || die "Javob zip emas"
APK="$(find "$TMP/out" -name '*.apk' ! -name '*unsigned*' | head -n 1)"
LINKS="$(find "$TMP/out" -name assetlinks.json | head -n 1)"
[ -n "$APK" ] || die "Zip ichida APK yo'q"
[ -n "$LINKS" ] || die "Zip ichida assetlinks.json yo'q"
grep -q 'sha256_cert_fingerprints' "$LINKS" || die "assetlinks.json ichida fingerprint yo'q"

if [ "$MODE" = "new" ]; then
  NEW_KS="$(find "$TMP/out" -name '*.keystore' | head -n 1)"
  [ -n "$NEW_KS" ] || die "Zip ichida keystore yo'q"
  cp "$NEW_KS" "$KS"
fi

mkdir -p "$PUBLIC_DIR/.well-known"
DEST="$PUBLIC_DIR/.well-known/assetlinks.json"
if [ -f "$DEST" ]; then cp "$DEST" "$KEY_DIR/assetlinks.old.json"; fi
cp "$LINKS" "$DEST"
cp "$APK" "$PUBLIC_DIR/davomat.apk"
chmod 644 "$DEST" "$PUBLIC_DIR/davomat.apk"

echo "TAYYOR: $PUBLIC_DIR/davomat.apk va $DEST"
echo "Kalitni zaxiralang: $KEY_DIR"
