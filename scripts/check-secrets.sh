#!/usr/bin/env bash
set -euo pipefail

# 提交开源仓库 / 打包 AiWorks 前的轻量密钥泄漏自检脚本
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "Checking for accidental committed secrets or .env files..."

if find . -maxdepth 4 \( -name ".env" -o -name ".env.local" -o -name "*.secret" \) -not -path "*/node_modules/*" | grep -q .; then
  echo "[WARN] 检测到本地环境/密钥文件（请确认未被 git add，且不在公开仓库内）："
  find . -maxdepth 4 \( -name ".env" -o -name ".env.local" -o -name "*.secret" \) -not -path "*/node_modules/*"
fi

if command -v rg >/dev/null 2>&1; then
  MATCHES=$(rg -n --hidden --glob '!.git/**' --glob '!node_modules/**' --glob '!.env*' --glob '!scripts/check-secrets.sh' \
    '(ZHIHU_ACCESS_SECRET|ZHIHU_OAUTH_APP_KEY|LLM_API_KEY)\s*=\s*[^\s]+' . || true)
  if [ -n "$MATCHES" ]; then
    echo "[FAIL] 发现疑似硬编码密钥："
    echo "$MATCHES"
    exit 1
  fi
fi

echo "[OK] 未在源码中检测到明显硬编码密钥。"
