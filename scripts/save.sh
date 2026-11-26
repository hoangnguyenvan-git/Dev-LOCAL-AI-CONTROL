#!/usr/bin/env sh
set -eu

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

git add -A

if ! sh "$ROOT/scripts/guard.sh"; then
  exit 1
fi

PC="${COMPUTERNAME:-$(hostname 2>/dev/null || echo PC)}"
TS="$(date '+%Y-%m-%d %H:%M')"
NOTE="${*:-update}"

if ! git diff --cached --quiet; then
  MSG="[$PC $TS] $NOTE"
  git commit -m "$MSG"
  printf '\033[32m[SAVE] Da commit local: %s\033[0m\n' "$MSG"
else
  printf '\033[33m[SAVE] Khong co thay doi moi de commit.\033[0m\n'
fi

if git remote get-url origin >/dev/null 2>&1; then
  push_out=""
  if push_out="$(git push origin main 2>&1)"; then
    [ -n "$push_out" ] && printf '%s\n' "$push_out"
    printf '\033[32m[PUSH] Da dong bo len origin/main.\033[0m\n'
  else
    printf '%s\n' "$push_out"
    case "$push_out" in
      *"non-fast-forward"*|*"fetch first"*|*"[rejected]"*)
        RESCUE_TS="$(date '+%Y%m%d-%H%M')"
        RESCUE_BRANCH="rescue-${PC}-${RESCUE_TS}"
        if git push origin "HEAD:refs/heads/${RESCUE_BRANCH}" 2>&1; then
          printf '\033[31m[CANH BAO] Lich su bi lech (non-fast-forward). Da day tam len nhanh %s — hay nho AI gop vao main!\033[0m\n' "$RESCUE_BRANCH"
        else
          printf '\033[31m[LOI] Lich su bi lech va khong the day nhanh rescue. Da giu commit an toan o local.\033[0m\n'
        fi
        exit 1
        ;;
      *)
        printf '\033[33m[CANH BAO] Chua push duoc (co the mat mang). Thay doi da duoc luu an toan o local.\033[0m\n'
        ;;
    esac
  fi
else
  printf '\033[33m[LOCAL] Chua co remote origin. Da luu commit an toan tai local.\033[0m\n'
fi
