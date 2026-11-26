#!/usr/bin/env sh
set -eu

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

MAX_BYTES=26214400
blocked=0

# Check staged added/modified files (NUL-delimited to support spaces/special chars)
tmp_list="$(mktemp)"
trap 'rm -f "$tmp_list"' EXIT
git -c core.quotepath=false diff --cached --name-only --diff-filter=AM -z > "$tmp_list"

while IFS= read -r -d '' file; do
  [ -n "$file" ] || continue

  # Exclude scripts/guard.sh itself
  case "$file" in
    scripts/guard.sh) continue ;;
  esac

  reason=""

  # 1. Check filename against secret patterns (case-insensitive)
  base_name="$(basename "$file")"
  lower_name="$(printf '%s' "$file" | tr '[:upper:]' '[:lower:]')"
  lower_base="$(printf '%s' "$base_name" | tr '[:upper:]' '[:lower:]')"

  case "$lower_base" in
    .env.example) ;;
    .env|.env.*)
      reason="Ten file thuoc nhom bi mat (.env)"
      ;;
    *secret*|*token*|*credential*|*.pem|*.pfx)
      reason="Ten file thuoc nhom bi mat ($base_name)"
      ;;
    *auth*.json|*key*.json|*.key)
      reason="Ten file thuoc nhom bi mat ($base_name)"
      ;;
  esac

  if [ -z "$reason" ]; then
    case "$lower_name" in
      *secret*|*token*|*credential*)
        reason="Duong dan file thuoc nhom bi mat ($file)"
        ;;
    esac
  fi

  # 2. Check file size > 25 MB
  if [ -z "$reason" ] && [ -f "$file" ]; then
    size_bytes="$(wc -c < "$file" | tr -d '[:space:]')"
    if [ "$size_bytes" -gt "$MAX_BYTES" ]; then
      size_mb=$(( (size_bytes + 1048575) / 1048576 ))
      reason="Dung luong file vuot qua 25 MB (~${size_mb} MB)"
    fi
  fi

  # 3. Check staged diff added lines for secret patterns
  if [ -z "$reason" ]; then
    hit="$(git diff --cached -U0 -- "$file" | grep -E '^\+[^+]' | grep -E -o 'BEGIN PRIVATE KEY|AIzaSy|ghp_|github_pat_|sk-proj-|sk-ant-' | head -n 1 || true)"
    if [ -n "$hit" ]; then
      reason="Noi dung diff chua chuoi nghi lo khoa/token ($hit)"
    fi
  fi

  if [ -n "$reason" ]; then
    git reset -q HEAD -- "$file" || true
    printf '\033[31m[CHAN] %s -> %s (da tu dong unstage)\033[0m\n' "$file" "$reason"
    blocked=1
  fi
done < "$tmp_list"

if [ "$blocked" -ne 0 ]; then
  printf '\033[31m[GUARD] Da chan commit vi co file vi pham quy tac an toan. Vui long kiem tra lai.\033[0m\n'
  exit 1
fi

exit 0
