#!/usr/bin/env bash
# SessionEnd hook: deletes this session's scratchpad, the harness's per-session temp folder
#   /tmp/claude-<uid>/<project-slug>/<session-id>/scratchpad
# Only that one folder, found by the exact session id from the hook payload (must be a UUID), owned by the
# current user and not a symlink. The sibling `started` marker, other sessions' folders and everything
# else are never touched. Anything a user wants to keep must not live in the scratchpad.
# Silent on success and when there is nothing to delete; always exits 0.
payload=$(cat 2>/dev/null)
sid=$(printf '%s' "$payload" | grep -o '"session_id" *: *"[^"]*"' | head -1 | sed 's/.*: *"\(.*\)"/\1/')
[[ "$sid" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] || exit 0

root="${REAP_SCRATCH_ROOT:-/tmp/claude-$(id -u)}"
me=$(id -u)
while IFS= read -r dir; do
  [ -d "$dir" ] && [ ! -L "$dir" ] || continue
  [ "$(stat -c %u "$dir" 2>/dev/null)" = "$me" ] || continue
  rm -rf -- "$dir"
done < <(find "$root" -mindepth 3 -maxdepth 3 -type d -name scratchpad -path "$root/*/$sid/scratchpad" 2>/dev/null)
exit 0
