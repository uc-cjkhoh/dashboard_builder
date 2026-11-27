#!/usr/bin/env bash
# Removes the temp files and folders a Claude session created, on Stop. Silent when nothing is found.
#
# Convention (tag at creation): a session names every temp file or folder it makes in $TMPDIR (default /tmp)
#   claude-tmp-<sid8>-<name>
# where <sid8> is the first 8 characters of its session id (the folder name of its scratchpad path, or the
# session_id in the hook payload). Nothing else is ever deleted, so another session's files and the user's own
# are safe whatever they are called.
#
#  1. This session's tagged entries go at once, unless a running process names them on its command line.
#  2. Tagged entries of ANY session older than REAP_TMP_STALE_MIN (default 1440 min) go too: a session that
#     crashed never ran its Stop. Same still-referenced exception.
#  3. Optional warning (never a deletion): REAP_WARN_DIRS is a colon-separated list of folders; a
#     `.git-backups-*` directory found up to two levels below one is reported.
# Only entries owned by the current user are touched.
payload=$(cat 2>/dev/null)

base="${TMPDIR:-/tmp}"
me=$(id -un)
stale=${REAP_TMP_STALE_MIN:-1440}
sid=$(printf '%s' "$payload" | grep -o '"session_id" *: *"[^"]*"' | head -1 | sed 's/.*: *"\(.*\)"/\1/')
sid8=${sid:0:8}
[[ "$sid8" =~ ^[0-9a-fA-F]{8}$ ]] || sid8=""

procs=$(ps -eo args= 2>/dev/null)
removed=0
reap() {  # paths on stdin; fed by process substitution so the counter survives
  local path
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    grep -qF -- "$path" <<<"$procs" && continue
    rm -rf -- "$path" && removed=$((removed + 1))
  done
}

if [ -n "$sid8" ]; then
  reap < <(find "$base" -maxdepth 1 -name "claude-tmp-${sid8}-*" -user "$me" 2>/dev/null)
fi
reap < <(find "$base" -maxdepth 1 -name 'claude-tmp-*' -user "$me" -mmin "+$stale" 2>/dev/null)

msg=""
[ "$removed" -gt 0 ] && msg="Removed $removed temp file(s) or folder(s) this session created."

if [ -n "$REAP_WARN_DIRS" ]; then
  IFS=: read -ra dirs <<<"$REAP_WARN_DIRS"
  for d in "${dirs[@]}"; do
    n=$(find "$d" -maxdepth 2 -type d -name '.git-backups-*' 2>/dev/null | wc -l)
    [ "$n" -gt 0 ] && msg="${msg:+$msg }Found $n .git-backups-* folder(s) under $d: never create these."
  done
fi

[ -n "$msg" ] && printf '{"systemMessage":"%s"}\n' "$msg"
exit 0
