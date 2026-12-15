#!/usr/bin/env bash
# Create the Android upload keystore with a store password and a key password
# you type, write app/android/key.properties, and set the four secrets on the
# `release` GitHub Environment. Passwords are read silently and never printed.
# The keystore is JKS because PKCS12 cannot hold a key password that differs
# from the store password.
#
#   scripts/new-upload-key.sh               # create key + key.properties + secrets
#   scripts/new-upload-key.sh --force       # replace an existing key (old one is kept)
#   scripts/new-upload-key.sh --no-github   # local files only, skip the secrets
set -euo pipefail

FORCE=0
GITHUB=1
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --no-github) GITHUB=0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KS="$ROOT/app/android/app/upload-keystore.jks"
PROPS="$ROOT/app/android/key.properties"
ALIAS="upload"
DNAME="${DNAME:-CN=PhoneDock Upload, O=CtrlAltDevelop}"
MIN_LEN=8

find_keytool() {
  if command -v keytool >/dev/null 2>&1 && keytool -help >/dev/null 2>&1; then command -v keytool; return; fi
  local c
  for c in \
    "${JAVA_HOME:-/nonexistent}/bin/keytool" \
    "$HOME/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" \
    "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" \
    "/opt/homebrew/opt/openjdk@21/bin/keytool"; do
    [ -x "$c" ] && { echo "$c"; return; }
  done
  return 1
}
KEYTOOL="$(find_keytool)" || { echo "keytool not found. Install a JDK or Android Studio." >&2; exit 1; }

if [ -e "$KS" ] && [ "$FORCE" -ne 1 ]; then
  echo "A keystore already exists at $KS. Re-run with --force to replace it (the old file is kept)." >&2
  exit 1
fi

read_password() { # $1 = prompt, result in REPLY_PASS
  local a b
  read -r -s -p "$1 (min $MIN_LEN chars): " a; echo
  read -r -s -p "Repeat: " b; echo
  [ "$a" = "$b" ] || { echo "Passwords do not match." >&2; exit 1; }
  [ "${#a}" -ge "$MIN_LEN" ] || { echo "Password must be at least $MIN_LEN characters." >&2; exit 1; }
  # A backslash or newline would be misread in key.properties.
  case "$a" in *\\*|*$'\n'*) echo "Password must not contain a backslash or newline." >&2; exit 1 ;; esac
  REPLY_PASS="$a"
}

read_password "Keystore (store) password"; PD_STORE="$REPLY_PASS"
read_password "Key password"; PD_KEY="$REPLY_PASS"
export PD_STORE PD_KEY

# Only now, with valid passwords in hand, move the old key aside.
if [ -e "$KS" ]; then
  OLD="$ROOT/app/android/app/upload-keystore.$(date +%s).jks"
  mv "$KS" "$OLD"
  echo "Old keystore kept at: $OLD"
fi

"$KEYTOOL" -genkeypair -keystore "$KS" -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 \
  -alias "$ALIAS" -dname "$DNAME" -storepass:env PD_STORE -keypass:env PD_KEY >/dev/null 2>&1
chmod 600 "$KS"

( umask 177
  printf 'storeFile=upload-keystore.jks\nstorePassword=%s\nkeyAlias=%s\nkeyPassword=%s\n' \
    "$PD_STORE" "$ALIAS" "$PD_KEY" > "$PROPS" )

if [ "$GITHUB" -eq 1 ]; then
  REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
  printf '%s' "$PD_STORE" | gh secret set ANDROID_KEYSTORE_PASSWORD --env release --repo "$REPO"
  printf '%s' "$PD_KEY"   | gh secret set ANDROID_KEY_PASSWORD --env release --repo "$REPO"
  printf '%s' "$ALIAS"   | gh secret set ANDROID_KEY_ALIAS --env release --repo "$REPO"
  base64 < "$KS"         | gh secret set ANDROID_KEYSTORE_BASE64 --env release --repo "$REPO"
fi

# Confirm both passwords really work: the store opens, and the key can be read with its own password.
"$KEYTOOL" -list -v -keystore "$KS" -storepass:env PD_STORE -alias "$ALIAS" -keypass:env PD_KEY 2>/dev/null \
  | grep -E "Keystore type|Certificate fingerprints|SHA256" | head -3
unset PD_STORE PD_KEY
echo
echo "Done. Keystore: $KS"
echo "Now back up the .jks and both passwords somewhere outside this computer."
