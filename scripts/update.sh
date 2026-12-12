#!/bin/sh
# Updates an installed Mist to the files in this checkout. Needs only POSIX sh, cp, cmp and mkdir
# (git, when there, limits the copy to tracked files).
#
#   git clone --depth 1 https://github.com/yi10235512/herdr-mist /tmp/herdr-mist
#   sh /tmp/herdr-mist/scripts/update.sh [--dry-run]
#
# Replaces what this repo ships: layouts/mist.*, every mods/<name>/ it contains, the theme and the
# background. A file that differs from yours is copied to <Herdr folder>/.bak-mist-update-<time>/ first,
# so local edits are not lost. Never touched: keys.json, mist-vault.json, mist-a11y/ (the downloaded
# references), your other layouts and mods. Nothing is deleted.
set -u
src=$(cd "$(dirname "$0")/.." && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
dry=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    *) echo "unknown option: $arg (use --dry-run)" >&2; exit 2 ;;
  esac
done

[ -d "$home/layouts" ] && [ -d "$home/mods" ] || { echo "No Herdr folder at $home (set HERDR_APP_HOME if it lives elsewhere)." >&2; exit 1; }
[ -f "$src/layouts/mist.json" ] || { echo "$src does not look like the herdr-mist repo." >&2; exit 1; }
[ "$src" = "$home" ] && { echo "This checkout is the Herdr folder itself; nothing to update." >&2; exit 1; }

stamp=$(date +%Y%m%d-%H%M%S)
backup="$home/.bak-mist-update-$stamp"
changed=0; added=0; same=0; failed=0
changed_mods=""

# Every file the repo ships, as paths relative to the repo root. In a git checkout that is what git
# tracks, so editor and herdr-app check leftovers (jsconfig.json, gpui-kit.d.ts, .DS_Store) stay behind.
files() {
  (cd "$src" && {
    ls layouts/mist.json layouts/mist.svg themes/mist-dark.json backgrounds/mist.png 2>/dev/null
    if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      git -c core.quotepath=off ls-files -- mods
    else
      find mods -type f ! -name .DS_Store ! -name jsconfig.json ! -name gpui-kit.d.ts
    fi
  })
}

list=$(mktemp) || exit 1
trap 'rm -f "$list"' EXIT
files > "$list"
while read -r rel; do
  from="$src/$rel"; to="$home/$rel"
  [ -f "$from" ] || continue
  if [ ! -e "$to" ]; then
    action=add
  elif cmp -s "$from" "$to"; then
    same=$((same + 1)); continue
  else
    action=replace
  fi
  if [ "$dry" = 1 ]; then
    echo "  would $action: $rel"
  else
    # Never overwrite a file whose backup failed: skip it and say so.
    if [ "$action" = replace ] && ! { mkdir -p "$backup/$(dirname "$rel")" && cp -p "$to" "$backup/$rel"; }; then
      echo "  SKIPPED (could not back it up first): $rel" >&2; failed=$((failed + 1)); continue
    fi
    if ! { mkdir -p "$(dirname "$to")" && cp -p "$from" "$to"; }; then
      echo "  FAILED to copy: $rel" >&2; failed=$((failed + 1)); continue
    fi
  fi
  if [ "$action" = add ]; then added=$((added + 1)); else changed=$((changed + 1)); fi
  mod=$(printf '%s' "$rel" | sed -n 's|^mods/\([^/]*\)/.*|\1|p')
  [ -n "$mod" ] && case " $changed_mods " in *" $mod "*) ;; *) changed_mods="$changed_mods $mod" ;; esac
done < "$list"

echo
if [ "$dry" = 1 ]; then
  echo "Dry run: $changed to replace, $added to add, $same already current. Nothing was written."
else
  echo "Updated: $changed replaced, $added added, $same already current."
  [ "$changed" -gt 0 ] && echo "Replaced files were copied to $backup first (diff them to see local edits)."
  [ "$failed" -gt 0 ] && echo "$failed file(s) were left as they were because of an error above (check permissions and disk space, then run again)." >&2
fi

# keys.json is yours: only say what is missing.
if [ -f "$src/keys.json" ]; then
  if [ ! -f "$home/keys.json" ] || ! grep -q "mist-bar.open" "$home/keys.json"; then
    echo "Note: $home/keys.json has no ctrl-b binding for mist-bar. Merge $src/keys.json into it (ask before replacing a key you use)."
  fi
fi

# The A11y skill lives outside the Herdr folder: refresh it only if it is already installed.
skill=${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}/a11y-reference
if [ -s "$skill/SKILL.md" ] && [ -d "$src/mods/a11y/skill" ] && [ "$dry" = 0 ]; then
  if ! cmp -s "$src/mods/a11y/skill/SKILL.md" "$skill/SKILL.md" || ! cmp -s "$src/mods/a11y/skill/read.sh" "$skill/read.sh"; then
    cp "$src/mods/a11y/skill/SKILL.md" "$src/mods/a11y/skill/read.sh" "$skill/" && echo "Refreshed the a11y-reference skill in $skill."
  fi
fi

# Check what changed, when herdr-app is here.
if [ "$dry" = 0 ] && [ -n "$changed_mods" ] && command -v herdr-app >/dev/null 2>&1; then
  echo
  for mod in $changed_mods; do
    [ -d "$home/mods/$mod" ] || continue
    if out=$(herdr-app check "$home/mods/$mod" 2>&1); then echo "check ok: $mod"; else echo "CHECK FAILED: $mod"; echo "$out" | grep -v WARN | head -5; fi
  done
fi

[ "$dry" = 0 ] && echo && echo "Herdr reloads changed mods by itself. If the layout looks unchanged, switch away and back (layout.switch) or restart Herdr."
[ "$failed" -gt 0 ] && exit 1
exit 0
