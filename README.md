# Illumi Family MVP · 童蒙家塾官网

这是童蒙家塾的双语官网和内容运营后台。访客可以了解项目、浏览首页内容和观看公开视频。运营人员登录后，在后台维护账号资料、首页视频配置及视频发布状态。前端和 API 随同一个 Cloudflare Worker 部署，每个远端环境有独立的 Worker。

本文依据 `feat/mvp` 的 `e272e37` 和 2026-12-16 的线上核验整理。

## 接手从哪里开始

1. **从 `feat/mvp` 继续。** GitHub 默认分支 `main`（`21b3f40`）停在模板脚手架阶段，`dev`（`0c53a19`）保存早期业务版本。三条远端分支均已核对，`main` 和 `dev` 是当前 `feat/mvp` 的祖先。可从当前分支另开开发分支，提交信息使用英文。
2. **先跑本地和测试。** 按下文启动本地站点，用 `pnpm test` 跑回归。本次 194 项测试全部通过，`pnpm run check` 和 `pnpm run check:prod` 都完成了 Wrangler dry-run。
3. **首个代码任务可先恢复构建基线。** `pnpm build` 当前在 `tsc -b` 报错，集中在 CMS 区块类型、首页视频空值及前端测试类型。`pnpm lint` 还有 7 个错误、2 个警告，主要涉及未使用变量及 React Hooks 规则。两个 `check` 脚本用的是 `tsc`，根 TypeScript 配置是项目引用入口，因此 dry-run 通过无法覆盖 `tsc -b` 的类型检查。

## Cloudflare 运行环境

| 项目 | 远端 dev | 远端 prod |
| --- | --- | --- |
| Wrangler 配置 | `env.dev`，`--env dev` | 顶层配置，部署用 `--env=""` |
| Worker / `APP_ENV` | `illumi-family-mvp-dev` / `dev` | `illumi-family-mvp` / `prod` |
| 官网 | [dev.illumi-family.com](https://dev.illumi-family.com) | [illumi-family.com](https://illumi-family.com) |
| 后台 | [admin-dev.illumi-family.com/admin](https://admin-dev.illumi-family.com/admin) | [admin.illumi-family.com/admin](https://admin.illumi-family.com/admin) |
| Worker 回退入口 | [dev workers.dev](https://illumi-family-mvp-dev.lguangcong0712.workers.dev) | [prod workers.dev](https://illumi-family-mvp.lguangcong0712.workers.dev) |
| D1 · `DB` | `illumi-family-db-dev` | `illumi-family-db` |
| KV · `CACHE` | 独立 dev 命名空间 | 独立 prod 命名空间 |
| R2 · `FILES` | `illumi-family-files-dev` | `illumi-family-files` |
| 当前线上 Worker Version ID | `cc2baf82-755e-47c1-8f3f-700ec4a52b4c` · 2026-05-05 | `0c0e3954-f70a-4d14-8eb6-ca02d12bc21f` · 2026-05-05 |

- **运行目标由 Wrangler 参数决定。** `pnpm dev` 用 dev 配置在本机运行，D1、KV、R2 默认使用本地状态 `.wrangler/state`。历史分支名称与远端环境无绑定关系。
- **Stream 账户由 dev 和 prod 共用。** 两边独立保存 D1 视频目录及发布状态，但引用同一批 Stream 对象。本地配置 Stream token 后也会调用真实服务。后台清理草稿会尝试删除 Stream 对象，可能影响引用了同一视频的其他环境。
- **2026-12-16 实测。** 四个自定义域名和两个回退域名的 `/api/health` 均返回 200、正确的 `appEnv` 和 `apiVersion: v1`。四个自定义域名上的 `/`、`/video`、双语首页内容 API 和公开视频 API 均返回 200，未登录的 `/api/admin/me` 返回 401。两套远端 D1 的迁移列表均显示 `No migrations to apply`。Worker 版本元数据显示来源为 Wrangler，部署记录未提供对应 Git SHA。本次核验覆盖 HTTP 和迁移状态，管理员登录及上传发布需使用账号另行验证。

## 功能地图

| 入口 | 当前功能 | 主要代码 |
| --- | --- | --- |
| `/` | 双语品牌首页，包含首页主视频、人物与家庭故事视频、内容矩阵及合作联系入口。首页同时使用代码内文案和已发布 CMS 配置 | [首页组件](src/react-app/routes/home-page.tsx)、[静态数据](src/react-app/routes/home-page.data.ts)、[各区块](src/react-app/routes/home/sections) |
| `/video?v=<streamVideoId>` | 独立视频播放页，按首页配置和视频目录组织播放列表，可通过 `v` 直达某条公开视频 | [播放页](src/react-app/routes/videos-page.tsx)、[链接和选片逻辑](src/react-app/lib/video-watch-route.ts) |
| `/legal/privacy`、`/legal/minor-protection`、`/legal/copyright` | 隐私、未成年人保护与版权页面 | [法律页数据](src/react-app/routes/legal-pages.data.ts) |
| `/auth` | 邮箱密码及 Google 登录。当前页面仅展示登录流程，Better Auth 后端保留邮箱注册及验证能力 | [登录页](src/react-app/routes/auth-page.tsx)、[Better Auth 配置](src/worker/shared/auth/better-auth.ts) |
| `/admin`、`/admin/profile` | 管理员入口及账号资料。通过权限检查后，`/admin` 由前端路由跳转至资料页 | [路由守卫](src/react-app/router.tsx)、[资料页](src/react-app/routes/admin-profile-page.tsx) |
| `/admin/cms` | 保存、发布首页核心视频、人物视频和家庭故事视频配置 | [CMS 页面](src/react-app/routes/admin-page.tsx)、[后台内容服务](src/worker/modules/admin/admin.service.ts) |
| `/admin/videos` | 视频直传、导入、同步目录、编辑、发布、下架及草稿清理 | [视频工作台](src/react-app/routes/admin-videos-page.tsx)、[视频服务](src/worker/modules/video/video.service.ts) |

业务背景文档还列有独立栏目和文章页、案例库、服务预约、结构化留资及多平台自动分发等规划。当前路由和数据模型主要覆盖官网展示、登录、首页 CMS 与视频发布。[业务背景](docs/core/biz-background.md)

## 架构和数据流

```mermaid
flowchart LR
    Browser["浏览器 · React SPA"]
    Edge["Cloudflare Worker"]
    Assets["Workers Static Assets · dist/client"]
    API["Hono · Router → Controller → Service → Repository"]
    Auth["Better Auth"]
    D1[("D1 · Drizzle")]
    KV[("KV · 公开内容缓存")]
    R2[("R2 · CMS 资产")]
    Stream["Cloudflare Stream"]
    Providers["Google OAuth / Resend"]
    Browser --> Edge
    Edge -->|"页面及静态文件"| Assets
    Edge -->|"/api/*"| API
    API --> D1
    API --> KV
    API --> R2
    API --> Auth
    Auth --> D1
    Auth --> Providers
    API -->|"签发直传 URL / 同步目录"| Stream
    Browser <-->|"视频直传与播放"| Stream
    Stream -->|"签名 webhook"| Edge
```

- **前端**用 React 19、TypeScript、Vite 6、TanStack Router 和 Query，样式栈为 Tailwind CSS 4 与 shadcn/ui。路由从 `src/react-app/router.tsx` 进入，同域 API 请求集中在 `src/react-app/lib/api.ts`，中英文资源在 `src/react-app/i18n`。
- **Worker** 从 `src/worker/index.ts` 进入，`app.ts` 挂载 Hono 中间件与领域路由。`assets.run_worker_first = ["/api/*"]` 将 API 优先交给 Worker，其余页面走静态资源和 SPA 回退。业务 JSON 使用 `{ success, data, requestId }` 或 `{ success, error, requestId }`，Better Auth 和二进制资产读取使用各自响应格式。
- **账号与权限**由 Better Auth 管理会话。用户和身份映射分别落在 `auth_*`、`app_users`、`user_identities` 与 `user_security_events`。管理 API 通过 `requireAdminSession` 校验会话、已验证邮箱和管理员白名单。白名单维护入口是 [admin-access.ts](src/worker/shared/auth/admin-access.ts)。账号表中另有历史 `users` 表。
- **首页 CMS** 用 `cms_entries` 和 `cms_revisions` 管理草稿、发布版本，`cms_assets` 与 `cms_entry_assets` 记录 R2 资产及关联。`cms_entries` 按 `(entry_key, locale)` 唯一。公开首页按 `zh-CN` 与 `en-US` 取已发布内容，缺失区块可回退到中文并返回 `fallbackFrom`。三个首页视频模块保存和发布时镜像到两种语言，发布后清理 `cms:home:published:v1:{locale}`。所引用视频须同时 `ready` 和 `published`。
- **视频**的文件、转码和播放由 Stream 负责，D1 的 `video_assets` 保存视频元数据、处理状态和当前环境的发布状态。浏览器拿到后台签发的 URL 后直接上传。处理状态由签名 webhook 或手动同步写回，只有 `ready + published` 进入公开列表，使用 KV 键 `videos:public:v1`。复用现有视频可导入 Stream ID 或同步目录。全量同步保留已有发布状态，连续两次完整同步都缺失的远端视频才自动下架，分页失败时跳过缺失下架。
- **数据和部署配置**位于 [Drizzle schema](src/worker/shared/db/schema)、[D1 SQL 迁移](drizzle/migrations)、[Wrangler 配置](wrangler.json)、[Vite 配置](vite.config.ts) 和 [项目脚本](package.json)。

### API 入口速查

| 范围 | 路径与方法 |
| --- | --- |
| 服务与健康 | `GET /api/`、`GET /api/health`。健康接口报告运行环境及 API 版本 |
| 鉴权与用户 | `/api/auth/*`、`POST /api/auth/identities/rollback`、`GET/PATCH /api/users/me` |
| 公开内容 | `GET /api/content/home?locale=zh-CN\|en-US`、`GET /api/content/videos`、`GET /api/content/assets/:assetId` |
| 后台资料与 CMS | `GET /api/admin/me`、`GET /api/admin/content/home`、`PUT /api/admin/content/home/:entryKey`、`POST /api/admin/content/home/:entryKey/publish`、`POST /api/admin/assets/upload` |
| 后台视频 | `GET /api/admin/videos`。在同一前缀下，`POST /upload-url`、`POST /import`、`POST /sync-catalog`、`PATCH/DELETE /:videoId`、`POST /:videoId/publish`、`POST /:videoId/unpublish`、`POST /:videoId/sync-status` |
| Stream 回调 | `POST /api/webhooks/stream`，校验 `Webhook-Signature` HMAC 签名 |

## 本地开发

本次使用 Node.js `24.13.1` 和仓库声明的 pnpm `10.10.0` 核验。安装时保留 `pnpm-lock.yaml` 及 `patches/`，其中含 Better Auth 适配器补丁。

```bash
pnpm install --frozen-lockfile
# 首次配置本地登录时执行，已有文件可直接编辑
cp -n .dev.vars.example .dev.vars.dev
pnpm run db:migrate:local
pnpm dev
```

打开 [localhost:5173](http://localhost:5173)。本地登录至少需要在 `.dev.vars.dev` 设置随机生成的 `BETTER_AUTH_SECRET` 和 `BETTER_AUTH_BASE_URL=http://localhost:5173`。验证邮件用 `RESEND_API_KEY`，Google 登录用 `GOOGLE_CLIENT_ID` 和 `GOOGLE_CLIENT_SECRET`。远端按 Worker 环境管理 secrets，Stream 后台和 webhook 分别依赖 `STREAM_API_TOKEN`、`STREAM_WEBHOOK_SECRET`。 [鉴权配置手册](docs/runbooks/better-auth-secret-runbook.md)

```bash
curl -fsS http://localhost:5173/api/health
curl -fsS 'http://localhost:5173/api/content/home?locale=zh-CN'
curl -fsS http://localhost:5173/api/content/videos
pnpm test
pnpm run lint
pnpm run build
```

本地健康检查应显示 `appEnv: dev`，刚迁移的本地 D1 有基础 CMS 数据，视频目录可以为空。遇到缺表或缺列，先核对 `pnpm exec wrangler d1 migrations list DB --env dev --local`。Schema 变更从 Drizzle schema 开始，通过 `pnpm run db:generate` 生成并审查迁移，再依次验证 local、远端 dev、远端 prod。模板脚手架见 [项目手册](.codex/skills/illumi-family-project-playbook/references/workflows.md#3-template-scaffold-workflow)。

## CI/CD 与发布

GitHub 无已注册的 Actions 工作流，保留的分支和历史也未发现 `.github/workflows`。仓库记录的发布方式是 **本地质量检查 → D1 迁移门禁 → 人工运行 Wrangler → 线上冒烟**。Cloudflare 版本记录确认使用 Wrangler 上传。若要确认 Cloudflare 侧是否另有 Git 触发器，需查看两套 Worker 的 **Settings → Builds** 和部署历史。[Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)

发布使用已审核提交。可从该提交建临时 Git worktree，安装锁定依赖后执行下列命令，避免把工作区中的其他修改一并上传。`deploy:dev`、`deploy:prod` 不含数据库迁移。`pnpm run deploy` 与 `pnpm run db:migrate` 均默认指向远端 dev。

### 1. 发布 dev

```bash
(
  set -e
  pnpm test
  pnpm run check
  pnpm run db:migrate:dev
  pending=$(pnpm exec wrangler d1 migrations list DB --env dev --remote)
  printf '%s\n' "$pending" | grep -F 'No migrations to apply'
  pnpm run deploy:dev
  curl -fsS https://dev.illumi-family.com/api/health | grep -F '"appEnv":"dev"'
)
```

### 2. 发布 prod

在同一发布提交的 dev 迁移与冒烟通过后执行。

```bash
(
  set -e
  pnpm test
  pnpm run check:prod
  pending=$(pnpm exec wrangler d1 migrations list DB --env dev --remote)
  printf '%s\n' "$pending" | grep -F 'No migrations to apply'
  pnpm run db:migrate:prod
  pending=$(pnpm exec wrangler d1 migrations list DB --remote)
  printf '%s\n' "$pending" | grep -F 'No migrations to apply'
  pnpm run deploy:prod
  curl -fsS https://illumi-family.com/api/health | grep -F '"appEnv":"prod"'
)
```

### 3. 冒烟、日志和回滚

- **冒烟**验证目标环境的健康检查、两种语言的首页内容 API、`/api/content/videos` 和 `/video`。在对应管理域检查未登录的 `/api/admin/me` 返回 401，再用有权限的账号验证本次变更涉及的后台操作。
- **记录** Git SHA、目标环境、Worker Version ID、D1 迁移结果和冒烟结果。用 `pnpm exec wrangler deployments list --env dev` 查看 dev 部署记录，用 `pnpm exec wrangler tail --env dev` 看日志。prod 查询使用 `--env=""`。API 错误可按响应里的 `requestId` 对照日志。
- **回滚**先确认上一稳定版本与当前数据库结构兼容，再重新部署稳定提交并复验。数据库问题优先用补充迁移前滚，依次过 local、dev、prod。

完整发布与排障步骤见 [开发部署运行手册](docs/runbooks/development-deployment-cicd-runbook.md)。改动架构、绑定、API、迁移或发布流程时，同步 [技术架构](docs/core/technical-architecture.md) 与 [项目 playbook](.codex/skills/illumi-family-project-playbook/SKILL.md)。

嘉木直播课件的 dev 预览、素材拆分和后续后台设计见 [嘉木直播发布方案](docs/runbooks/jiamu-live-publishing.md)。
