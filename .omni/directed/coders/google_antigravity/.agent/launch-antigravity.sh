#!/usr/bin/env bash
set -euo pipefail
export CLOUD_CODE_URL="http://127.0.0.1:50999"
export ANTIGRAVITY_CLOUD_CODE_URL="http://127.0.0.1:50999"
echo "Antigravity CLOUD_CODE_URL=http://127.0.0.1:50999 (8 моделей)"
exec antigravity .
