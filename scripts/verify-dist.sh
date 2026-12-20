#!/bin/bash
# Checks the package users download: soundcloud-account-switcher.zip, as built by `pnpm zip`.
# Prints ok/FAIL per check and exits non-zero on any failure. CI and the release workflow run it.
set -u
ZIP=${1:-soundcloud-account-switcher.zip}
FAIL=0
ok()  { printf 'ok    %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; FAIL=1; }

[ -f "$ZIP" ] || { bad "$ZIP exists (run pnpm zip)"; exit 1; }
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
unzip -q "$ZIP" -d "$T"

files=$(cd "$T" && find . -type f | sed 's|^\./||' | sort | tr '\n' ' ')
want="background.js icons/icon-128.png icons/icon-16.png icons/icon-32.png icons/icon-48.png manifest.json popup.css popup.html popup.js tokens.css "
[ "$files" = "$want" ] && ok "exactly the expected files at the zip's root" || bad "unexpected file list: $files"

check() { # check <description> <node expression over m (manifest) and p (package.json)>
  if node -e "const fs=require('fs');const m=JSON.parse(fs.readFileSync('$T/manifest.json','utf8'));const p=JSON.parse(fs.readFileSync('package.json','utf8'));process.exit(($2)?0:1)"; then ok "$1"; else bad "$1"; fi
}
check "manifest version 3" 'm.manifest_version===3'
check "manifest version equals package.json version" 'm.version===p.version'
check "name says it is for SoundCloud, not by it" 'm.name==="Account Switcher for SoundCloud"&&m.description.includes("Unofficial")'
check "description fits the store's 132 characters" 'm.description.length<=132'
check "permissions are exactly cookies, storage, webRequest" 'JSON.stringify([...m.permissions].sort())===JSON.stringify(["cookies","storage","webRequest"])'
check "host permission is only soundcloud.com and its subdomains" 'JSON.stringify(m.host_permissions)===JSON.stringify(["https://*.soundcloud.com/*"])'
check "no content scripts, no externally_connectable" '!m.content_scripts&&!m.externally_connectable'

js="$T/background.js $T/popup.js"
grep -q "https://api-v2.soundcloud.com" "$T/background.js" && ok "background talks to api-v2.soundcloud.com" || bad "background.js lacks the SoundCloud API origin"
if grep -l -E 'https?://(localhost|127\.0\.0\.1)' $js >/dev/null; then bad "a bundle mentions localhost (an e2e build was zipped?)"; else ok "no localhost in the bundles"; fi
if grep -l -E '\beval\(|new Function\(' $js >/dev/null; then bad "eval or new Function in a bundle"; else ok "no eval or new Function"; fi
if grep -l -E 'sourceMappingURL|/Users/|/home/' $js >/dev/null; then bad "a source map or a build machine path in a bundle"; else ok "no source maps or machine paths"; fi
if grep -l -E 'https?://' $js | xargs grep -o -h -E 'https?://[a-zA-Z0-9.-]+' | sort -u | grep -v -E '^https://(soundcloud\.com|api-v2\.soundcloud\.com)$' | grep -q .; then
  bad "a bundle names a host other than soundcloud.com / api-v2.soundcloud.com"
else ok "the bundles only name soundcloud.com and api-v2.soundcloud.com"; fi

exit $FAIL
