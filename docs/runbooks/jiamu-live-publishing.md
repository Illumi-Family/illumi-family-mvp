# 嘉木直播 HTML 发布方案

## 本期入口与素材

| 直播 | 英文路径 | 采用的源稿 |
| --- | --- | --- |
| 第一场 | `/jiamu-camp/live/session-01` | `01_第一场直播_v5_直播与分享版.html` |
| 第二场 | `/jiamu-camp/live/session-02` | `02_第二场直播_三境连接成长路径_直播与分享版.html` |

`jiamu-camp` 对应嘉木营，`session-01`、`session-02` 按场次编号，更新标题后链接仍可沿用。选用源目录中独立的直播与分享版。另一个 PowerPoint 导出的 `.htm` 依赖配套文件夹，PPT、讲稿、试讲文件和备份继续留在原资料目录。

两个源稿各约 24 MB 和 19 MB，含共计 128 处内嵌 WebP 和第一场的 2 段 MP4。发布时抽出 WebP、MP4 和原有演示脚本，HTML 分别约 60 KB 和 91 KB，保留文字、视觉样式、目录、锚点、浏览和演示模式。图片从私有 R2 加载，MP4 在打开片段时加载并支持按字节请求。原稿及发布后的内容文件都保存在资料存储中，Git 记录处理脚本、路由和说明。

## 架构选择

| 方案 | 适合的场景与代价 |
| --- | --- |
| Workers Static Assets 放整页和素材 | 适合内容可公开、发布频率低的活动。改稿需要重发 Worker，普通静态目录也容易让同路由下的媒体绕开页面权限 |
| **现阶段采用私有 R2 + Worker 路由** | 可直接承接已完成的分享版，页面和图片、视频共用权限。更新内容单独上传，现有 R2 绑定即可落地 |
| **后续采用 D1 元数据与版本 + 私有 R2 + 内容后台** | 资料增多以后支持检索、草稿、审核、上下架和回滚。需要补内容模型、后台界面和按角色授权 |

dev 使用 `illumi-family-files-dev`，当前无公开 R2 地址或自定义域名。Worker 在 `/jiamu-camp/live/*` 先校验已验证的管理员会话，再读取当前场次的 HTML 或带内容哈希的素材。响应禁止共享缓存和索引。给成员分发需明确使用成员权限还是另审公开版。完整版中包含家庭及活动照片和起点卡内容。

## dev 更新与验收

在仓库根目录运行。用实际路径替换下列源文件变量，输出目录使用独立临时目录。

```bash
prepared="$(mktemp -d)"
node tools/jiamu-live/prepare.mjs session-01 "$session_one_source" "$prepared"
node tools/jiamu-live/prepare.mjs session-02 "$session_two_source" "$prepared"
node tools/jiamu-live/upload-dev.mjs "$prepared"
```

上传脚本仅写 dev。先上传哈希素材，全部成功后再更新两场 HTML。上传失败可从同一输出目录重跑，脚本会读取本地上传记录并重试网络错误。若远端素材已移除，使用新输出目录重新生成完整发布包。改稿保留上一版已审核包，以便重新上传旧 HTML 回滚。撤下 dev 路由可回滚到之前的稳定 Worker 版本，也可部署关闭对应路由的提交。

按 [标准 dev 发版流程](development-deployment-cicd-runbook.md#71-dev-发布标准) 部署 Worker 后，在同一 dev 域名登录管理员账号，再打开两场页面。验收覆盖手机浏览、桌面投屏、目录和键盘切页、图片大图、第一场 MP4 播放及拖动。退出登录后直开 HTML 或图片、视频链接应返回 401。确认阅读体验和发布范围后，再单独准备生产 R2 的素材及 Worker 配置。

## 模板、CRUD 与发布后台

1. **抽取共用演示模板。** 统一章节目录、阅读与演示模式、键盘切页、图片查看和视频弹窗。内容用 JSON 或表单维护章节、正文、引文、图片和视频。对历史 HTML 保留导入能力，任意上传的脚本需要独立审核或隔离运行。
2. **建立资料管理模块。** 在现有管理员后台增加「资料」入口。D1 保存内容条目与版本，基础字段包括项目、类型、场次 slug、标题、可见范围、版本状态、模板版本和当前发布版本。R2 保存原稿、发布包和正版本引用的资源，图片使用内容哈希去重。
3. **连通运营操作。** 支持创建、列表、查看、编辑和归档。上传先生成草稿和受控预览，校验引用完整后再发布。稳定链接始终读取当前发布版本。下架或回滚通过变更版本指针完成，历史文件可按保留策略清理。
4. **避免每次上传就部署。** Worker、模板和数据契约改动走 dev → prod 代码发布。日常内容更新由后台发布，独立记录操作者和版本。新建 schema 后同步技术架构、项目 playbook 与运行手册。

Cloudflare 参考资料见 [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) 和 [静态资源的 Worker 优先路由](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)。
