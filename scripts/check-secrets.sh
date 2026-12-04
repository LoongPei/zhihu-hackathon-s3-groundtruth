#!/usr/bin/env bash
set -euo pipefail

# 提交开源仓库 / 打包 AiWorks 前的密钥与敏感信息自检脚本
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "Checking for accidental committed secrets, keys, or private intranet identifiers..."

if find . -maxdepth 4 \( -name ".env" -o -name ".env.local" -o -name "*.secret" \) -not -path "*/node_modules/*" | grep -q .; then
  echo "[INFO] 检测到本地忽略的密钥文件（确认不在 git 跟踪列表中）："
  find . -maxdepth 4 \( -name ".env" -o -name ".env.local" -o -name "*.secret" \) -not -path "*/node_modules/*"
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  TRACKED_ENV=$(git ls-files | grep -E '(^|/)\.env(\.local)?$|\.secret$|\.key$|\.pem$|\.zip$' || true)
  if [ -n "$TRACKED_ENV" ]; then
    echo "[FAIL] 以下敏感文件已被 git 跟踪，严禁提交到开源仓库："
    echo "$TRACKED_ENV"
    exit 1
  fi
fi

if command -v rg >/dev/null 2>&1; then
  MATCHES=$(rg -n --hidden --glob '!.git/**' --glob '!**/node_modules/**' --glob '!web/.next/**' --glob '!.env*' --glob '!web/.env*' --glob '!保留文件夹/**' --glob '!scripts/check-secrets.sh' \
    '(ZHIHU_ACCESS_SECRET|ZHIHU_OAUTH_APP_KEY|LLM_API_KEY)\s*=\s*[^\s]+|gho_[A-Za-z0-9_]+|sk-[A-Za-z0-9]{20,}|\b30\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b' . || true)
  if [ -n "$MATCHES" ]; then
    echo "[FAIL] 发现疑似硬编码密钥或公司敏感内网信息："
    echo "$MATCHES"
    exit 1
  fi
fi

echo "[OK] 源码与 Git 跟踪列表均未检测到密钥或敏感内网信息。"
