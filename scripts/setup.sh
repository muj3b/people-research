#!/bin/sh
# No sudo, account credentials, global installs, or model download.
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
check=0; whisper=0; browser=0
for arg in "$@"; do
  case "$arg" in --install) ;; --check) check=1;; --whisper) whisper=1;; --browser) browser=1;; *) echo 'Usage: sh scripts/setup.sh [--check | --install] [--whisper] [--browser]' >&2; exit 2;; esac
done
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)' || { echo 'Node.js 22+ needed for CLI mode; use host browser/connector mode otherwise.' >&2; exit 1; }
if [ "$check" = 0 ]; then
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
    echo 'No working Python venv; checking Node collectors anyway.' >&2
  else
    if "$py" -c 'from importlib.metadata import version; [version(x) for x in ("yt-dlp","yt-dlp-ejs","gallery-dl","youtube-transcript-api")]' >/dev/null 2>&1 && "$py" -m pip check >/dev/null 2>&1; then
      echo 'Reusing installed media and captions dependencies.' >&2
    else
      "$py" -m pip --disable-pip-version-check install --no-cache-dir -r scripts/requirements.txt >&2 || echo 'Some media tools could not install; see doctor output.' >&2
    fi
    if [ "$whisper" = 1 ]; then
      if "$py" -c 'import faster_whisper' >/dev/null 2>&1; then
        echo 'Reusing installed local faster-whisper.' >&2
      elif [ -n "${WHISPER_PYTHON:-}" ] && "$WHISPER_PYTHON" -c 'import faster_whisper, yt_dlp' >/dev/null 2>&1; then
        echo 'Reusing compatible WHISPER_PYTHON (faster-whisper and yt-dlp).' >&2
      elif command -v "${PYTHON:-python3}" >/dev/null 2>&1 && "${PYTHON:-python3}" -c 'import faster_whisper, yt_dlp' >/dev/null 2>&1; then
        command -v "${PYTHON:-python3}" > .people-research/whisper-python
        echo 'Reusing compatible faster-whisper from the host Python.' >&2
      else
        "$py" -m pip --disable-pip-version-check install --no-cache-dir -r scripts/requirements-whisper.txt >&2 || echo 'Whisper unavailable; captions/browser still work.' >&2
      fi
    fi
  fi
  if [ "$browser" = 1 ]; then
    if [ ! -f .people-research/browser/node_modules/playwright-core/package.json ]; then
      if command -v npm >/dev/null 2>&1; then
        npm install --prefix .people-research/browser --cache .people-research/npm-cache --no-audit --no-fund --ignore-scripts playwright-core@1.65.2 >&2 || echo 'Browser package install failed; try the host browser.' >&2
      fi
    fi
    if [ -f .people-research/browser/node_modules/playwright-core/cli.js ]; then
      if ! node -e 'process.exit(require("./scripts/browser").browserBinary()?0:1)'; then
        PLAYWRIGHT_BROWSERS_PATH="$root/.people-research/browsers" node .people-research/browser/node_modules/playwright-core/cli.js install chromium >&2 || echo 'Chromium unavailable; try the host browser.' >&2
      else
        echo 'Reusing an installed Chromium binary with an empty browser context.' >&2
      fi
    fi
  fi
fi
node scripts/people-research.js doctor
