#!/bin/sh
# No sudo, account credentials, global installs, or model download by default.
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
mode=${1:---install}
case "$mode" in --install|--check|--whisper) ;; *) echo 'Usage: sh scripts/setup.sh [--install|--check|--whisper]' >&2; exit 2;; esac
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)' || { echo 'Node.js 22+ is needed for CLI mode; use browser/connector mode otherwise.' >&2; exit 1; }
if [ "$mode" != --check ]; then
  mkdir -p .people-research
  py=.people-research/venv/bin/python
  if ! "$py" -m pip --version >/dev/null 2>&1; then
    for candidate in "${PYTHON:-python3}" python3.13 python3.12 python3.11 /opt/homebrew/bin/python3.13 /opt/homebrew/bin/python3.11 /usr/local/bin/python3.13 /usr/local/bin/python3.11; do
      command -v "$candidate" >/dev/null 2>&1 || continue
      "$candidate" -c 'import sys, venv; sys.exit(not ((3, 10) <= sys.version_info[:2] <= (3, 14)))' >/dev/null 2>&1 || continue
      if "$candidate" -m venv --clear .people-research/venv >&2 && "$py" -m pip --version >/dev/null 2>&1; then break; fi
    done
  fi
  if ! "$py" -m pip --version >/dev/null 2>&1; then
    echo 'No working Python venv; checking native Node collectors anyway.' >&2
  else
    if ! "$py" -m pip --disable-pip-version-check install --no-cache-dir -r scripts/requirements.txt >&2; then
      echo 'Some media tools could not install; see doctor output.' >&2
    fi
    if [ "$mode" = --whisper ]; then
      "$py" -m pip --disable-pip-version-check install --no-cache-dir -r scripts/requirements-whisper.txt >&2 || echo 'Whisper install failed; keeping captions/browser routes.' >&2
    fi
  fi
fi
node scripts/people-research.js doctor
