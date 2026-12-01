# 技术设计文档：知尺 / ZhiVerify（方案 A+ · Next.js + Node · AiWorks 部署）

> 架构目标：在 6 天内交付高完成度、零崩溃、可直接一键部署到知乎 AiWorks（无独立数据库）的生产级黑客松 MVP，完整支撑「现实世界同行评审 & 可反转决策对账台」。

---

## 1. 架构约束与安全红线

1. **无独立数据库（适配知乎 AiWorks）**：
   - 3 个王牌预设案例的完整核验快照 → `web/src/data/presets/*.json`（秒开体验 + 断网/超额兜底）
   - 热榜缓存、重复查询结果缓存、OAuth 会话表 → Node 进程内 LRU `Map` + TTL（上限防 OOM）
   - 用户收藏的核验单 / 最近查询记录 → 浏览器 `localStorage`
2. **零密钥泄漏原则**：
   - `ZHIHU_ACCESS_SECRET`、`ZHIHU_OAUTH_APP_KEY`、`LLM_API_KEY` 仅存于 `web/.env.local`（已加入 `.gitignore`，并设为 `chmod 600`），全部通过服务端 Route Handlers 调用，严禁传递到客户端或打印进日志。
3. **Mock / Live 无缝切换**：
   - `ZHIHU_API_MODE=live` 调用真实 `developer.zhihu.com` 接口；
   - `ZHIHU_API_MODE=mock` 或 OAuth 尚未开通（12.05 前）时，优雅降级到本地夹具数据，并在界面诚实标注当前模式。

---

## 2. 核心业务数据流（SSE 流式 4 阶段管线）

用户输入「决策问题 / 粘贴一段产品或技术宣称 / 点选热榜」→ `POST /api/verify` 返回 `text/event-stream`：

```text
[Stage 1 · 1-3s] Claim 拆解与检索规划（LLM）
  └─ 提取 4–5 条可证伪主张（Claims） + 2–3 个决定反转的分水岭条件（FlipAxes）
  └─ 生成并发检索词：全网官方口径词 + 知乎正反/踩坑/实测扩词

[Stage 2 · 2-5s] 双源并发取证（Node 服务端并行调用知乎开放平台）
  ├─ global_search (1–2路)：拉取官方参数/媒体宣称底座
  ├─ zhihu_search  (2–3路)：拉取知乎实测/踩坑/长期复盘（含 CommentInfoList、EditTime、AuthorityLevel）
  └─ (若已 OAuth 登录) user/followees & collections：匹配信任圈答主

[Stage 3 · 3-6s] 信噪比审计 & 逐条证伪对账（LLM 结构化 JSON 生成）
  ├─ 过滤漏斗统计：总召回数 → 剔除软广/过时/低信息密度条数 → 保留硬核证据数 → 捞出沧海遗珠数
  ├─ 逐条 Claim 生成：全网口径 vs 知乎一线实测 + 评论区反杀补丁 +  verdict（supported / conditional / debunked / outdated）
  └─ 为每个 FlipAxis 选项预先映射对应的「结论反转规则」与「触发证据 ID」

[Stage 4 · 0ms 本地响应] 交互式结论反转模拟器（前端纯客户端实时计算）
  └─ 用户拖动/切换 3 个个人条件开关 → 毫秒级重算各条 Claim 适用状态、总风险评分与触发反转的知乎原话，不重复消耗 LLM/API 额度！
```

> **架构亮点**：把「条件反转规则」在 Stage 3 一次性结构化生成，Stage 4 用户在现场路演反复切换条件滑块时 **0 延迟、0 额外 Token、100% 稳定不卡顿**！

---

## 3. 核心 TypeScript 数据模型（`web/src/lib/types.ts` 草案）

```ts
export type VerdictType = "supported" | "conditional" | "debunked" | "outdated" | "insufficient";

export interface EvidenceItem {
  id: string;
  source: "zhihu" | "global";
  title: string;
  url: string;                     // 保留官方 UTM 回链
  authorName: string;
  authorBadgeText?: string;
  voteUpCount?: number;
  commentCount?: number;
  authorityLevel?: string;         // "1" | "2" | "3" | "4"
  editDate?: string;               // YYYY-MM-DD，用于时效审计
  excerpt: string;                 // 原文核心摘录
  commentCounterpoint?: string;    // 来自 CommentInfoList 的评论区纠偏/补刀
  isHiddenGem?: boolean;           // 低赞但高信息密度/带具体数据的沧海遗珠
  hiddenGemReason?: string;
  isFollowedAuthor?: boolean;      // OAuth 信任圈命中
}

export interface ClaimAudit {
  id: string;
  claimText: string;               // 被核验的纸面宣称
  globalStance: string;            // 全网主流/官方口径摘要
  zhihuReality: string;            // 知乎一线实测汇总
  verdict: VerdictType;
  confidence: "high" | "medium" | "low";
  keyNuance: string;               // 一句话点破前提或翻车原因
  evidenceIds: string[];           // 关联证据 ID（可点击溯源）
  // 当用户切换某些条件值时，该条主张的结论如何动态变化
  conditionOverrides?: Array<{
    axisId: string;
    whenOptionId: string;
    newVerdict: VerdictType;
    overrideNote: string;
    triggerEvidenceId?: string;
  }>;
}

export interface FlipAxis {
  id: string;                      // 如 "budget" | "scale" | "frequency"
  label: string;                   // 如 "团队并发规模"
  options: Array<{
    id: string;
    label: string;                 // 如 "中小流量 (<50 QPS)" / "高并发生产"
    description: string;
  }>;
  defaultOptionId: string;
}

export interface SignalFunnel {
  totalScanned: number;            // 原始召回总数
  filteredNoise: number;           // 剔除软广/情绪/复读/过时条数
  retainedEvidence: number;        // 保留的有效证据数
  hiddenGemsFound: number;         // 打捞出的沧海遗珠数
  filterReasons: Array<{ label: string; count: number }>;
}

export interface VerifyReport {
  id: string;
  mode: "live" | "preset" | "mock";
  inputRaw: string;
  topicTitle: string;
  generatedAt: string;
  executiveVerdict: string;        // 一句话总判断
  funnel: SignalFunnel;
  flipAxes: FlipAxis[];
  claims: ClaimAudit[];
  evidences: Record<string, EvidenceItem>;
  quotaNotice?: string;
}
```

---

## 4. 知乎开放平台接口契约（已核对官方 `http-api.md`）

统一鉴权头（所有接口均在服务端注入）：
- `Authorization: Bearer ${process.env.ZHIHU_ACCESS_SECRET}`
- `X-Request-Timestamp: ${Math.floor(Date.now() / 1000)}`
- `Content-Type: application/json`

| 能力 | Endpoint | 免费日配额 | 缓存策略 |
|---|---|---|---|
| 知乎搜索 | `GET /api/v1/content/zhihu_search?Query=...&Count=10` | 5,000 / 天 | 同 Query 内存缓存 15 分钟 |
| 全网搜索 | `GET /api/v1/content/global_search?Query=...&Count=10` | 5,000 / 天 | 同 Query 内存缓存 15 分钟 |
| 知乎热榜 | `GET /api/v1/content/hot_list?Limit=20` | 100 / 天 | 全局内存缓存 30 分钟 |
| 问题推荐 | `GET /api/v1/user/question_recommendations?Query=...&Count=5` | `question_discovery` | 15 分钟缓存 |
| 回答摘要 | `GET /api/v1/content/question_answers?QuestionUrl=...&Limit=20` | `question_discovery` | 15 分钟缓存 |
| 额度查询 | `GET /api/v1/quota` | 不消耗额度 | 启动/状态页按需查 |
| 知乎 OAuth 基础信息 | `GET https://openapi.zhihu.com/user` | 按授权用户 | Session Map 缓存，**`uid` 用正则/BigInt 无损转 string** |
| 授权用户关注/收藏 | `GET /api/v1/user/followees` & `collections`（带 `X-OAuth-Token`） | `user_data` | Session 级缓存 10 分钟 |

---

## 5. 目录与路由规划（`web/`）

```text
web/src/
├── app/
│   ├── page.tsx                        # 主工作台（输入框 + 3 预设王牌案例 + 今日热榜条 + 对账台）
│   └── api/
│       ├── verify/route.ts             # SSE 流式核心核验管线
│       ├── zhihu/
│       │   ├── hot/route.ts            # 带 30 分钟缓存的热榜代理
│       │   └── quota/route.ts          # 脱敏额度状态查询
│       └── auth/
│           ├── login/route.ts          # OAuth state 生成与跳转
│           ├── callback/route.ts       # Token 交换 + uid 无损解析 + HttpOnly Cookie
│           ├── me/route.ts             # 当前登录态与信任圈摘要
│           └── logout/route.ts         # 清理会话
├── components/
│   ├── ClaimInputHero.tsx              # 宣称输入 / 预设切换 / 热榜快选
│   ├── SignalFunnelBar.tsx             # 信噪比过滤漏斗 + 沧海遗珠雷达徽章
│   ├── FlipConditionSimulator.tsx      # 可拖拽/切换的结论反转模拟器
│   ├── ClaimAuditMatrix.tsx            # 核心逐条对账卡片（全网口径 vs 知乎实测 + 评论区反杀）
│   ├── EvidenceDrawer.tsx              # 证据原文摘录、答主认证与一键跳回知乎原回答
│   └── ExportReviewModal.tsx           # 一键生成带溯源链接的知乎避坑复盘 Markdown
├── lib/
│   ├── types.ts                        # 统一数据结构
│   ├── cache.ts                        # 轻量 LRU + TTL 内存缓存
│   ├── zhihu/
│   │   ├── client.ts                   # 官方 HTTP API 封装 + 30001 限流降级
│   │   └── oauth.ts                    # OAuth 协议与 uid 无损解析
│   └── llm/
│       ├── client.ts                   # OpenAI 兼容 LLM 客户端（不限底层模型）
│       └── pipeline.ts                 # Stage 1–3 Prompt 与结构化 JSON 校验
└── data/
    └── presets/                        # 3 个预置高质量真实核验快照 JSON
```

---

- **LLM 推理零成本双通道设计**：
  - 默认 `LLM_PROVIDER=zhihu_zhida`：直接复用 `ZHIHU_ACCESS_SECRET` 调用知乎官方 `POST https://developer.zhihu.com/v1/chat/completions`（`zhida-fast-1p5`，每日免费 100 次，实测 3s 返回严格 JSON）。
  - 为极致节省 `zhida_openai` 配额：单次核验最多消耗 1–2 次调用（短问题可合并检索规划与对账为 1 次）；同输入 15 分钟服务端缓存；3 套王牌预设案例 0 消耗秒开；前端反转滑块 0 消耗纯本地计算。
  - 可选 `LLM_PROVIDER=custom`：仅当广场爆量超 100 次/天时可随时配置外部 OpenAI 兼容模型无缝接管。

## 6. 容错与降级清单

- **错误码 `30001`（频率/日额度限制）**：立即停止重试，优先返回缓存结果或清晰提示“今日搜索额度已达上限，可先体验内置精选真实核验案例”。
- **知乎实测样本不足**：诚实标为 `insufficient`（待社区实测验证），不编造经历，提供「一键去知乎提问」外链。
- **LLM 输出 JSON 异常**：带一次自动修复重解析；仍失败时回退至原始双源证据并排视图，确保永不白屏。
