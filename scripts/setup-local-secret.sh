#!/usr/bin/env bash
set -euo pipefail

# 安全写入本地密钥到 web/.env.local（使用 read -s 静默输入，不回显、不进终端历史、chmod 600）
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT_DIR/web/.env.local"
TEMPLATE_FILE="$ROOT_DIR/.env.example"

if [ ! -f "$ENV_FILE" ]; then
  cp "$TEMPLATE_FILE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "已基于 .env.example 初始化 web/.env.local (权限 600)"
fi

echo ""
echo "请输入你的知乎开放平台 Access Secret（输入时屏幕不会显示字符，按回车确认）："
read -r -s ACCESS_SECRET
echo ""

if [ -z "$ACCESS_SECRET" ]; then
  echo "[ABORT] 未输入内容，未修改 web/.env.local"
  exit 1
fi

# 使用环境变量传递，避免密钥出现在命令行参数(ps)或日志文件
ZHIHU_SECRET_INPUT="$ACCESS_SECRET" node -e '
const fs = require("fs");
const envPath = process.argv[1];
const secret = process.env.ZHIHU_SECRET_INPUT.trim();
let content = fs.readFileSync(envPath, "utf8");
const upsert = (text, key, val) => {
  const re = new RegExp(`^${key}=.*$`, "m");
  return re.test(text) ? text.replace(re, `${key}=${val}`) : `${text.trimEnd()}\n${key}=${val}\n`;
};
content = upsert(content, "ZHIHU_ACCESS_SECRET", secret);
content = upsert(content, "ZHIHU_API_MODE", "live");
fs.writeFileSync(envPath, content, { mode: 0o600 });
' "$ENV_FILE"

unset ACCESS_SECRET
chmod 600 "$ENV_FILE"

echo "[OK] 已安全写入 web/.env.local，并切换 ZHIHU_API_MODE=live。"
echo "下一步可运行无泄漏验收脚本（只查询免费额度，不打印密钥）："
echo "  node scripts/verify-zhihu-api.mjs"
