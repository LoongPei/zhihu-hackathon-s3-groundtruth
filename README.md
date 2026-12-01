# 知乎黑客松 S3 · 湾区共创季（AI × 知识与探索）

> 项目名称：**真尺 · GroundTruth**（现实世界同行评审仪）
> 队伍名称：**GroundTruth**
> 核心主张：**全网负责宣称，知乎负责证伪——信号对齐 · 可追溯 · 可验证**
> 参赛赛道：**赛道 01｜AI × 知识与探索（社区 × 知识发现）**
> 团队规模：1–5 人组队
> 交付形态：Web 全栈（Next.js / React + Node，无独立数据库，适配知乎 AiWorks 一键部署）

## 目录结构

```text
.
├── docs/
│   ├── competition-guide.md      # 赛事规则、赛程、评分维度、API 配额与部署约束速查
│   ├── research/ideation.md      # 选题收敛、知乎真实痛点调研与方案对比
│   ├── proposal/product-proposal.md  # 【必交】产品说明计划书
│   ├── design/tech-design.md     # 系统架构、API 契约、OAuth 与无数据库数据设计
│   └── devlog/README.md          # 【原创佐证】AI 交互记录、开发日志与素材引用披露
├── web/                          # 【核心代码】Next.js + Node 全栈应用（AiWorks 部署根）
│   ├── public/                   # 静态资源
│   └── src/
│       ├── app/                  # 页面路由与 API Route Handlers（auth / zhihu）
│       ├── components/           # 前端 UI 组件
│       ├── lib/zhihu/            # 知乎开放平台 API / OAuth 适配与 Mock 降级层
│       ├── lib/llm/              # LLM / Agent 编排层
│       └── data/                 # 本地 JSON 种子数据与 Mock 夹具
├── assets/
│   ├── brand/                    # Logo、截图、架构图、UI 原型
│   └── zhihu-ip/                 # 刘看山 IP 素材（仅限赛期非商用）
├── pitch/
│   ├── demo-video-script.md      # 【选交加分】演示视频分镜与脚本
│   └── final-pitch-outline.md    # 【决赛】5 分钟 Demo + 3 分钟 Q&A 演练大纲
└── scripts/                      # 提交前密钥检查与 AiWorks 打包辅助脚本
```

## 7 天冲刺里程碑（2026-11-30 → 12-07）

- [ ] **Day 1（11.30）**：全员完成官网报名、加小助手入群、建队、领看山工作台 800 美元积分；完成选题收敛（`docs/research/ideation.md`）
- [ ] **Day 2（12.01）**：定稿产品与技术设计（`docs/design/tech-design.md`）；配置 `zhihu-cli` 与 `Access Secret`；初始化 `web/` Next.js 工程并跑通 Mock 主流程
- [ ] **Day 3–4（12.02–12.03）**：接入知乎真实搜索 / 热榜 / 直答接口 + Agent 核心编排；完成核心交互 UI；**注意 12.04 23:59 报名截止**
- [ ] **Day 5（12.04）**：完成端到端可运行 MVP、异常/额度耗尽降级提示；撰写产品说明计划书初稿
- [ ] **Day 6（12.05）**：参加 10:00 线上开幕式；在活动页创建项目拿到 OAuth `App ID / App Key`，联调真实知乎登录；在 AiWorks 预览部署并尽早发布上线积累人气
- [ ] **Day 7（12.06–12.07 10:00 前）**：全流程压测与提交前自检；录制演示视频；整理开源仓库与计划书定稿；**12.07 10:00 前完成最终提报**

## 团队分工（组队后填写）

- **产品 & 调研**：TBD
- **前端 & 交互设计**：TBD
- **后端 & Agent / 知乎 API**：TBD
- **部署、测试 & 路演材料**：TBD

## 提交前检查清单

- [ ] 公网可运行体验链接（评委免配环境，含测试账号或真实知乎 OAuth）
- [ ] 产品说明计划书定稿（覆盖知乎生态契合度与开放能力说明）
- [ ] GitHub / Gitee 公开代码仓库（确认无任何密钥、Token、隐私数据）
- [ ] 公开项目演示视频链接
- [ ] 留存 `docs/devlog/` 原创过程记录
