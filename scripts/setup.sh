#!/usr/bin/env sh
set -eu

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

git config --local pull.ff only
git config --local fetch.prune true
git config --local push.autoSetupRemote true
git config --local core.autocrlf true
git config --local core.longpaths true
git config --local core.hooksPath .githooks

chmod +x .githooks/pre-commit scripts/*.sh 2>/dev/null || true

printf '\033[32m[SETUP] Da cau hinh Git local thanh cong (hooksPath=.githooks).\033[0m\n'
