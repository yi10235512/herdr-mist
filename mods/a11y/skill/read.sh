#!/bin/sh
# Prints one downloaded page as plain text.  Usage: read.sh <id | title words>
#   read.sh 1.4.3          read.sh contrast          read.sh dialog-modal/examples/dialog
# Ids are in index.tsv (kind, id, level, title, file); WCAG ids look like 1.4.3, APG ids like dialog-modal.
dest=${MIST_A11Y_DIR:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mist-a11y}
q=${1:?usage: read.sh <id | title words>}
[ -f "$dest/index.tsv" ] || { echo "No local A11y reference at $dest (the Mist layout for Herdr keeps it there)." >&2; exit 1; }
file=$(awk -F'\t' -v q="$q" '$2 == q { print $5; exit }' "$dest/index.tsv")
[ -n "$file" ] || file=$(awk -F'\t' -v q="$(printf %s "$q" | tr 'A-Z' 'a-z')" 'tolower($4) ~ q { print $5; exit }' "$dest/index.tsv")
[ -n "$file" ] && [ -f "$dest/$file" ] || { echo "No page matches: $q" >&2; exit 1; }
perl -0pe '
  ($_) = /(<main.*?<\/main>)/s;
  s/<(script|style|svg|nav|button)\b.*?<\/\1>//gis;
  s/<br\s*\/?>/\n/gi;
  s/<(h[1-6])\b[^>]*>/\n\n## /gi;
  s/<li\b[^>]*>/\n- /gi;
  s/<dt\b[^>]*>/\n/gi; s/<\/dt>/:\n/gi; s/<\/dd>/\n/gi;
  s/<(\/p|\/tr|\/dd|\/div|\/section|\/pre)>/\n/gi;
  s/<[^>]+>//g;
  s/&nbsp;/ /g; s/&lt;/</g; s/&gt;/>/g; s/&quot;/"/g; s/&#39;/'"'"'/g; s/&amp;/&/g;
  s/[ \t]+\n/\n/g; s/^[ \t]+//mg; s/\n{3,}/\n\n/g; s/^## *\n+(?=[A-Za-z])/## /mg;
' "$dest/$file"
