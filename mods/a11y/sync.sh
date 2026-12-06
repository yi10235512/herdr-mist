#!/bin/sh
# Downloads the WCAG 2.2 Understanding pages and the APG patterns/examples that urls.txt lists
# (W3C's published HTML, about 9 MB) into <Herdr folder>/mist-a11y/ for the A11y panel.
# Needs only curl. Safe to re-run: pages already downloaded are skipped (-f downloads them again).
set -u
here=$(cd "$(dirname "$0")" && pwd)
dest=${MIST_A11Y_DIR:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mist-a11y}
force=0; [ "${1:-}" = "-f" ] && force=1
total=$(wc -l < "$here/urls.txt" | tr -d ' ')
mkdir -p "$dest"
n=0; failed=0
while read -r file url; do
  n=$((n + 1))
  if [ "$force" = 0 ] && [ -s "$dest/$file" ]; then continue; fi
  mkdir -p "$dest/$(dirname "$file")"
  if curl -fsS --max-time 30 -A "mist-a11y-sync" -o "$dest/$file.part" "$url"; then
    mv "$dest/$file.part" "$dest/$file"
  else
    rm -f "$dest/$file.part"; failed=$((failed + 1)); echo "failed: $url" >&2
  fi
  printf '\r%s/%s ' "$n" "$total"
  sleep 0.3  # one request at a time, gently
done < "$here/urls.txt"
echo
cat > "$dest/NOTICE.txt" <<TXT
Last synced: $(date +%Y-%m-%d)
These pages are copies of W3C's published WCAG 2.2 Understanding documents and ARIA Authoring
Practices Guide (APG), kept locally for reference. (c) W3C (MIT, ERCIM, Keio, Beihang), used under the
W3C Software and Document License: https://www.w3.org/copyright/software-license-2023/
The original of each page is at the URL listed in urls.txt.
TXT
cp "$here/urls.txt" "$here/index.tsv" "$dest/"
# index.json is written last: the A11y button appears once it exists and nothing failed.
if [ "$failed" = 0 ]; then cp "$here/manifest.json" "$dest/index.json"; echo "done: $total pages in $dest"
else echo "$failed page(s) failed; run this again to retry" >&2; exit 1; fi
