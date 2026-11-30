#!/usr/bin/env sh
# Rule W5 (docs/best-practices.md): commits never carry a Co-Authored-By
# trailer, and are authored by petar (the git config). Run by
# .beads/hooks/commit-msg. Rejects instead of rewriting, so the author sees why.
msg_file="$1"
if grep -qiE '^[[:space:]]*co-authored-by:' "$msg_file"; then
  echo "commit-msg: remove the Co-Authored-By trailer (rule W5 in docs/best-practices.md)." >&2
  exit 1
fi
