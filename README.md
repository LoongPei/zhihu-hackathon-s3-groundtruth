# 真尺 · GroundTruth

> **全网看宣传，知乎看实测** — 知乎黑客松 S3 · 湾区共创季（赛道 01｜AI × 知识与探索）参赛作品  
> 队伍：**GroundTruth**（罗伯特·张三、今晚熬夜背书、早爬三米晚滑二的蜗牛）

![真尺 GroundTruth 项目封面](assets/brand/hackathon-cover-16x9.png)

## 项目简介

做技术选型、评估跨城通勤或购买大件家电前，人们通常会先刷到大量官网参数、短视频种草贴和通用 AI 摘要；真正决定会不会踩坑的前提条件与一线实测，往往藏在知乎高赞回答的长尾反例与评论区纠偏里。

**真尺（GroundTruth）** 是一台以知乎社区一线实测为主证、站外官方资料为交叉验证的实时 AI 事实核查与反例验证台：

- **独立核验工作台**：单输入框极简入口 + 3 组真实知乎原帖示例 + 15 条知乎实时热榜轮播与悬停摘要预览；输出一句话定调、红黄绿滑动刻度条、多断言并排对照与分组溯源抽屉。
- **证据驱动 0ms 条件反转**：先完成双源检索与多断言核对，再由独立阶段从知乎答主原文分水岭提炼 2–3 个用户前提轴；用户切换自身处境时在浏览器本地 0ms 重算刻度与分条判断（纯谣言与单一新闻自动返回 0 轴，不硬造假开关）。
- **知乎刷回答实景（主站伴读）**：在模拟知乎回答阅读页中划选任意可疑句子，呼出贴合知乎原生样式的深色四键工具条发起单句验真；核验后自动留下彩色持久下划线与「已验」角标，并支持一键生成带答主出处的评论区补充草稿。
- **四项确定性核验闸门**：断言极性一致护栏（杜绝谣言误标绿灯）、证据反推条件（杜绝盲猜假开关）、低赞好答打捞与精选评论同屏纠偏、原接口原文直出（杜绝 AI 改写臆测与假链接）。

## 整体架构与四阶段无状态渐进管线

![真尺系统整体架构全景](assets/brand/fig5-architecture.png)

- **技术栈**：Next.js 15（App Router）+ React 19 + TypeScript + Tailwind CSS v4 + Lucide React，无独立数据库、零外部付费大模型依赖。
- **知乎开放平台六大能力**：`zhihu_search`（主力实测检索）、`global_search`（站外权威交叉复核）、`hot_list`（实时热榜）、`question_answers`（母问题回答摘要）、`zhida-fast-1p5`（断言拆解 / 核对 / 条件反推）、知乎 OAuth + `user/followees`（已关注答主高亮）。
- **Serverless 无状态工程适配**：保留常规环境 `POST /api/verify` SSE 流式入口的同时，提供 `POST /api/verify/step` 四阶段无状态渐进 JSON 管线（`plan → search → audit_claims → audit_flips`，单步 1.5–4.0s）与 HMAC-SHA256 无状态签名 `HttpOnly` 会话 Cookie，原生适配知乎 AI Works（CloudBase HTTP 云函数）及常规 Node 环境。

## 仓库目录

```text
.
├── web/                              # Next.js 15 + React 19 全栈应用根目录
│   └── src/
│       ├── app/                      # 页面与 API Route Handlers (verify / verify/step / zhihu / auth)
│       ├── components/               # 独立核验工作台、知乎刷回答实景、热榜、刻度条、来源悬停卡
│       ├── lib/llm/                  # 四阶段核验管线与直答客户端
│       ├── lib/zhihu/                # 知乎开放平台客户端、无状态 OAuth 与 int64 uid 无损解析
│       ├── lib/                      # LRU+TTL 缓存、前端 0ms 条件引擎、四步渐进客户端
│       └── data/                     # 3 组内置真实案例快照（17 条真实知乎与权威原链）
├── docs/
│   ├── proposal/
│   │   ├── product-proposal.md       # 【必交】产品说明计划书（含 9 张高清实机图与架构图）
│   │   └── product-proposal-for-doc.md # 协作文档纯文本占位版
│   ├── design/tech-design.md         # 系统设计与接口契约
│   ├── research/ideation.md          # 选题调研与差异化定位
│   ├── devlog/README.md              # 开发日志与原创过程佐证
│   └── competition-guide.md          # 赛程、开放能力与合规约束速查
├── assets/brand/                     # 品牌封面、ICON、实机截图与高清架构信息图
├── pitch/                            # 演示视频分镜与决赛路演大纲
└── scripts/                          # 密钥静默写入、API 联调与提交前密钥扫描脚本
```

## 本地运行与自检

环境要求：Node.js 20+（推荐 22）与 npm。

```bash
# 1. 进入应用目录并安装依赖
cd web
npm ci

# 2. 运行 ../scripts/setup-local-secret.sh 静默写入本地密钥（或参考 web/.env.example 配置 web/.env.local）
#    必填项：ZHIHU_ACCESS_SECRET（知乎开放平台个人中心申请）
#    可选项：ZHIHU_OAUTH_APP_ID / ZHIHU_OAUTH_APP_KEY / ZHIHU_OAUTH_REDIRECT_URI

# 3. 启动本地开发服务（默认 http://localhost:3000）
npm run dev
```

常用工程校验命令：

```bash
cd web && npm run typecheck     # TypeScript 类型零错误校验
cd web && npm run build         # 生产构建校验
./scripts/check-secrets.sh      # 提交前密钥与敏感信息零泄露扫描
```

## 关键文档与交付状态

- 产品说明计划书（图文完整版）：[`docs/proposal/product-proposal.md`](docs/proposal/product-proposal.md)
- 产品说明计划书（PDF 审阅版）：[`docs/proposal/真尺_GroundTruth_产品说明计划书.pdf`](docs/proposal/真尺_GroundTruth_产品说明计划书.pdf)
- 线上公网体验地址：<https://tic3lj8ssfe1.aiworks.site>
- 项目演示视频：<https://www.zhihu.com/pin/2112598870635058159>
- 知乎 AI Works 项目页：<https://www.zhihu.com/project/detail/270814>（v1.0.2 已正式上线）
- 开发日志与开源许可清单：[`docs/devlog/README.md`](docs/devlog/README.md)

## 开源许可与原创说明

本项目依托 Next.js、React、Tailwind CSS、Lucide React 等 MIT/ISC 开源组件与知乎开放平台官方接口构建；全部产品设计、交互实现、核验管线与提示词编排均由 GroundTruth 团队在知乎黑客松 S3 赛期内独立完成。
