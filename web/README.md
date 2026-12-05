# 真尺 · GroundTruth Web 全栈工程

基于 Next.js 15（App Router）+ React 19 + TypeScript + Tailwind CSS v4 构建，无独立数据库，支持本地开发、常规 Node 服务及知乎 AI Works（CloudBase HTTP 云函数）源码部署。

## 目录结构

- `src/app/page.tsx`：应用主入口（双模式工作台）
- `src/app/api/verify/step/route.ts`：四阶段无状态渐进 JSON 核验接口（`plan` / `search` / `audit_claims` / `audit_flips` / `audit_fallback`，适配无状态 Serverless 时限）
- `src/app/api/verify/route.ts`：统一 SSE 流式核验接口（常规长连接环境备用）
- `src/app/api/zhihu/hot/route.ts`、`quota/route.ts`：知乎实时热榜与额度查询代理
- `src/app/api/auth/{login,callback,me,logout}/route.ts`：知乎 OAuth 完整登录闭环（含 `uid` int64 无损解析与 HMAC-SHA256 无状态签名 `HttpOnly` 会话）
- `src/components/`：`ZhiVerifyWorkbench`、`ZhihuEmbedDemo`、`HotTopicsBar`、`VerdictGauge`、`SourceHoverCard`、`EvidenceDrawer`、`ExportMarkdownModal`、`GroundTruthMark`
- `src/lib/llm/`：`pipeline.ts`（四阶段核验管线与极性/证据反推护栏）、`client.ts`（知乎直答调用封装）
- `src/lib/zhihu/`：`client.ts`（知乎开放平台接口与清洗封装）、`oauth.ts`（无状态签名会话工具）
- `src/lib/`：`cache.ts`（有界 LRU + TTL 缓存）、`verdict.ts`（前端 0ms 本地条件引擎）、`verify-client.ts`（前端四步渐进编排与重试降级）
- `src/data/presets.ts`：3 组真实知乎原帖与权威来源快照（共 17 条真实链接，零配额即时体验）

## 本地启动

```bash
npm ci
# 在 web/.env.local 配置 ZHIHU_ACCESS_SECRET（不要提交到 Git）
npm run dev
```

校验命令：

```bash
npm run typecheck
npm run build
```
