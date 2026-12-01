# Web 全栈应用目录（Next.js + Node · 适配 AiWorks 部署）

本目录为最终可独立运行与打包部署的 Web 全栈工程根目录。

## 预设子目录说明

- `public/`：静态资源
- `src/app/`：Next.js App Router 页面与布局
- `src/app/api/auth/`：知乎 OAuth 登录、回调、退出与会话查询路由
- `src/app/api/zhihu/`：知乎开放平台接口服务端代理与内存缓存路由
- `src/components/`：前端 UI 组件
- `src/lib/zhihu/`：知乎 API 客户端、OAuth 工具（含 `uid` int64 无损解析）与 Mock 模式
- `src/lib/llm/`：大模型调用与 Agent 编排
- `src/data/`：本地只读 JSON 数据与 Mock 样本（满足 AiWorks 无独立数据库限制）

> 下一步：确定具体项目名称与选题后，在此目录下执行 Next.js 脚手架初始化并配置 `.env.local`。
