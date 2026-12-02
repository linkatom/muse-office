# Muse AI 办公室（Muse Office）

L0–L4 五层多智能体治理驱动的 **3D 智能体协作工作室** 与 **云端/本机双模协作看板系统**（[GitHub 主页](https://github.com/linkatom)）。

- **线上工作室全景**：[打开腾讯云办公室 (`/office/`)](https://earth-observation-demo-dc30d4676-1302277736.tcloudbaseapp.com/office/)
- **线上协作看板**：[打开协作看板 (`/office/relay/`)](https://earth-observation-demo-dc30d4676-1302277736.tcloudbaseapp.com/office/relay/)
- **个人工程门户（独立仓库）**：[ARCH·CORE 个人工程星图 (`arch-core-portal`)](https://github.com/linkatom/arch-core-portal) · [线上门户](https://earth-observation-demo-dc30d4676-1302277736.tcloudbaseapp.com/)

> 腾讯云测试域名首次访问可能出现「页面访问提示」，倒计时结束后点击「确定访问」即可进入。

---

## 核心特性

1. **六区自动剖视 3D 工作室（`/office/`）**
   - 场景划分为 **会客厅、指挥室、创作室、我的办公室、机房、技术室** 六个功能区，支持自动剖视/完整墙体切换、多视角预设及「跟随稿件」视角。
   - 左侧墙面大屏与右侧边栏提供 **9 个带 Logo 的公共网站快捷入口**（ChatGPT、Claude、Gemini、Grok、抖音、Bilibili、GitHub、微信公众号、Agents Anywhere）。
   - 支持 **「自由交接」「三人分镜演练」「办公室任务」** 三种协作模式：点击「打开桌面任务卡」选「分镜稿」，可现场演练创作制作 → 技术退回补图 → 指挥审阅定稿，并在任务卡中打开 `V1` / `V2` 稿件阅读页（`draft.html`）。
2. **双模协作看板（`/office/relay/`）**
   - **同套规则双端运行**：云端基于 CloudBase 云函数（`relay/cloud/index.cjs`）+ 腾讯云 PostgreSQL（`relay/cloud/schema.sql`，启用 RLS）；本机基于 Node.js + SQLite（`relay/local.mjs`），两处共用 `relay/model.cjs` 与 `relay/guide.cjs`。
   - **席位与动态成员**：内置「本人、指挥、技术、创作」四席；本人可在「成员与席位」新增 **Muse / Dot / 其他** 成员，生成带签名的 **14 天有效期专属邀请链接**（`relay/cloud/invites.cjs`），持续访问约每 2 分钟刷新活动状态与已读回执（UTC+8）。
   - **交接复核与派工模板**：支持需求已读确认与反馈、指挥收件箱线索核对与建议、自定义或套用 **派工模板**、双席 **「提交复核 → 复核通过/退回修改 → 本人确认完成」** 闭环，以及 **「需协助」** 标记追踪。
3. **五层治理与七步闭环（L0–L4）**
   - L0（人/决策者）→ L1（人机交互/看板）→ L2（智能指挥）→ L3（执行节点）→ L4（本机能力与资源），严格分层不越层；任何对外发布或关键交付必须经过复核并退回 L1 人工确认。

---

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `public/scenes/muse-daily.html` | 已定版的三维场景基线，内嵌工作室模型、三套服装、动画轨迹与工位屏幕数据 |
| `scripts/daily_studio.html`、`daily_viewer.js`、`daily_screens.js` | 工作室 3D 渲染、相机预设、动画播放、大屏交互与任务卡前端 |
| `src/three/officeActions.js` | 发现标记、受理、派工、工位处理、交接、汇报、结办 7 种动作组合与校验 |
| `src/three/dailyWorkflow.js`、`src/three/museActions.js` | 协调三位 Muse 起身、取放稿件、交接盘占位与让开门口两条件门禁 |
| `src/three/deskTasks.js`、`src/three/deskPlayback.js` | 桌面任务记录、模拟排程、版本产出、收件箱与刷新回放 |
| `scripts/desk_task_store.mjs`、`scripts/daily_browser_tasks.js` | 本机文件存储（`workspace/storyboards/`）与公网浏览器存储 |
| `relay/` | 双模协作看板后端规则（`model.cjs`）、本机 SQLite 服务、CloudBase 云函数与前端界面 |
| `studies/muse-motion-kit/`、`studies/studio-layout/`、`studies/window-office/` | Blender 动作脚本、布局设计图、样片视频与接入讨论文档 |
| `server.mjs` | 本地伴侣服务端（3789 端口）：提供 `/api/desk-tasks`、`/api/local-state`、SSE 与 `/relay/` |

---

## 本地运行与构建校验

在项目根目录使用 **Node.js 24**。全新工作目录先安装依赖：

```powershell
npm ci
```

构建发布包、运行四项全链路校验并启动本地工作室（默认 `http://127.0.0.1:3789/scenes/muse-daily.html#all`）：

```powershell
npm run build:office
npm run check:office
npm start
```

- `npm run build:office`：从 `public/scenes/muse-daily.html` 提取模型与轨迹，重建本地前端并打包发布产物到 `dist/office/`（含工作室首页、`draft.html` 阅稿页、压缩参考图与 `relay/` 前端）。
- `npm run check:office`：依次校验三人动作交接与门禁（`check_daily_workflow.mjs`）、桌面任务卡与排队回放（`check_desk_tasks.mjs`）、窗边交接步频排程（`check_handoff_schedule.mjs`）以及双模协作看板全权限与模板流程（`check_relay_board.mjs`）。
- 首次在本机访问 `/relay/` 时，会在 `%LOCALAPPDATA%\MuseOfficeRelay\` 自动生成《席位入口与提示词.html》和本机 SQLite 数据库；生成云函数部署包与线上邀请页可执行 `node scripts/prepare_relay_cloud.mjs`。

> 若在 Blender 中修改了角色或场景模型，先用 `scripts/export_daily_studio.py` 导出数据，再运行 `node scripts/build_daily_live.mjs` 更新基线场景。

---

## 云端托管与相关项目

- CloudBase `/office/` 静态子路径部署命令（请在确保个人配置与云函数 API 就绪后执行）：

```powershell
tcb hosting deploy ./dist/office office -e earth-observation-demo-dc30d4676 --safe --verify --entry index.html
```

- 个人主页与全系列作品图鉴见独立仓库：[ARCH·CORE 个人工程星图 (`arch-core-portal`)](https://github.com/linkatom/arch-core-portal)。
- 相关开源工程：[联合观测 (`joint-observation`)](https://github.com/linkatom/joint-observation) · [地球超体 (`earth-hypervolume`)](https://github.com/linkatom/earth-hypervolume)。
