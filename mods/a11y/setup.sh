#!/bin/sh
# Optional A11y reference setup: asks, downloads WCAG 2.2 + APG (sync.sh), and installs the
# a11y-reference skill for Claude Code. Nothing is fetched unless the answer is yes.
#   sh setup.sh          ask first (needs a terminal)
#   sh setup.sh --yes    the person already said yes (agents: ask them first, then use this)
#   sh setup.sh --status show what is installed
set -u
here=$(cd "$(dirname "$0")" && pwd)
data=${MIST_A11Y_DIR:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mist-a11y}
skills=${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}/a11y-reference

status() {
  if [ -s "$data/index.json" ]; then echo "references: downloaded ($data)"; else echo "references: not downloaded"; fi
  if [ -s "$skills/SKILL.md" ]; then echo "skill:      installed ($skills)"; else echo "skill:      not installed"; fi
}

case "${1:-}" in
  --status) status; exit 0 ;;
  --yes) ;;
  *)
    if [ -t 0 ]; then
      printf 'Download the WCAG 2.2 and APG references (about 9 MB from w3.org) for the A11y panel? [y/N] '
      read -r answer
      case "$answer" in y|Y|yes|YES) ;; *) echo "Skipped. Run this again any time."; exit 0 ;; esac
    else
      echo "Not a terminal, so nothing was done. Ask the person first; if they want it, run: sh $0 --yes" >&2
      exit 2
    fi ;;
esac

command -v curl >/dev/null 2>&1 || { echo "curl is required to download the references." >&2; exit 1; }
sh "$here/sync.sh" || exit 1

mkdir -p "$skills" && cp "$here/skill/SKILL.md" "$here/skill/read.sh" "$skills/" && echo "Installed the a11y-reference skill to $skills"
echo
status
echo "The A11y button appears next to Files and Changes within a few seconds."
