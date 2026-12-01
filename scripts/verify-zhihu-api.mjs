#!/usr/bin/env node
/**
 * 知乎开放平台 API 安全自检脚本（Node 24+，零第三方依赖）
 *
 * 安全承诺：
 * - 仅在本地进程内存读取 web/.env.local 中的 ZHIHU_ACCESS_SECRET
 * - 绝不在 stdout / stderr 中打印密钥、Authorization 请求头或任何敏感片段
 *
 * 用法：
 *   node scripts/verify-zhihu-api.mjs                       # 仅校验鉴权与查询当日额度（不消耗业务额度）
 *   node scripts/verify-zhihu-api.mjs --sample "vLLM SGLang" # 额外跑 1 次知乎搜索 + 1 次全网搜索验货
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
  return true;
}

loadEnvFile(path.join(rootDir, "web", ".env.local"));
loadEnvFile(path.join(rootDir, ".env.local"));

const secret = (process.env.ZHIHU_ACCESS_SECRET || "").trim();
if (!secret) {
  console.error("[FAIL] 未检测到 ZHIHU_ACCESS_SECRET。请先在终端运行：bash scripts/setup-local-secret.sh");
  process.exit(1);
}

async function callZhihuApi(endpoint, params = {}) {
  const url = new URL(`https://developer.zhihu.com${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }

  const startedAt = Date.now();
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      "Content-Type": "application/json",
    },
  });
  const latencyMs = Date.now() - startedAt;
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { rawPreview: text.slice(0, 200) };
  }
  return { status: resp.status, latencyMs, json };
}

async function main() {
  console.log("=== 1. 鉴权与当日额度校验（GET /api/v1/quota，不消耗业务额度） ===");
  const quotaRes = await callZhihuApi("/api/v1/quota");
  console.log(`HTTP ${quotaRes.status} (${quotaRes.latencyMs} ms)`);

  if (quotaRes.status !== 200 || quotaRes.json?.Code !== 0) {
    console.error("[FAIL] 接口校验未通过：", {
      status: quotaRes.status,
      code: quotaRes.json?.Code,
      message: quotaRes.json?.Message || quotaRes.json?.rawPreview,
    });
    process.exit(1);
  }

  const quotas = Array.isArray(quotaRes.json?.Data) ? quotaRes.json.Data : [];
  console.log("[OK] Access Secret 鉴权通过！当前账号可用能力与当日额度：");
  for (const q of quotas) {
    console.log(
      `  - ${q.APIName} (${q.APIID}): 剩余 ${q.RemainingQuota} / ${q.TotalQuota} (已用 ${q.TotalUsed})`
    );
  }

  const sampleIdx = process.argv.indexOf("--sample");
  const sampleQuery = sampleIdx !== -1 ? process.argv[sampleIdx + 1] : "";
  if (!sampleQuery) {
    console.log("\n提示：如需实测知乎搜索 + 全网搜索真实字段与信噪比，可运行：");
    console.log('  node scripts/verify-zhihu-api.mjs --sample "vLLM SGLang 踩坑"');
    return;
  }

  console.log(`\n=== 2. 双源并发检索验货（Query: "${sampleQuery}"） ===`);
  const [zhihuRes, globalRes] = await Promise.all([
    callZhihuApi("/api/v1/content/zhihu_search", { Query: sampleQuery, Count: 5 }),
    callZhihuApi("/api/v1/content/global_search", { Query: sampleQuery, Count: 5 }),
  ]);

  const summarize = (label, res) => {
    const items = res.json?.Data?.Items || [];
    console.log(
      `\n[${label}] HTTP ${res.status} | Code=${res.json?.Code} | ${res.latencyMs} ms | 返回 ${items.length} 条`
    );
    items.slice(0, 3).forEach((item, i) => {
      const editDate = item.EditTime
        ? new Date(Number(item.EditTime) * 1000).toISOString().slice(0, 10)
        : "unknown";
      console.log(
        `  #${i + 1} [${item.ContentType || "Web"}] ${item.Title} | 赞:${item.VoteUpCount ?? "-"} 评:${item.CommentCount ?? "-"} 权威:${item.AuthorityLevel ?? "-"} 更新:${editDate}`
      );
      console.log(
        `      作者:${item.AuthorName || "-"} (${item.AuthorBadgeText || "无认证"}) | 精选评:${item.CommentInfoList?.length || 0}条 | 文本长度:${(item.ContentText || "").length}字`
      );
      console.log(`      URL: ${item.Url}`);
    });
  };

  summarize("知乎搜索 zhihu_search", zhihuRes);
  summarize("全网搜索 global_search", globalRes);
}

main().catch((err) => {
  console.error("[ERROR]", err?.message || err);
  process.exit(1);
});
