# Muse 状态接入说明

办公室支持 **GitHub 私有库同步** 与 **本地状态文件/HTTP 上报** 两种方式，有变化才刷新，画面中的 Muse 小人会自动抽走墙上的网页卡或跑去对应的实操电脑！

## 方式 A：GitHub 私有库同步（推荐跨端 / 远程协调）
让你的 3 个 Muse（或指挥脚本）在状态变化时，更新你 GitHub 私有库中的状态文件（支持**单文件** `status/muse-state.json` 或**多文件目录** `status/` 下各自更新 `muse-chief.json`、`muse-01.json`、`muse-02.json` 避免冲突）。

### 单个 Muse 独立文件格式示例 (`status/muse-01.json`)
```json
{
  "agentId": "muse-01",
  "status": "browsing_web",
  "summary": "正在调研抖音点赞视频里的 AI 自动剪辑思路",
  "activeWebCardId": "douyin",
  "targetNodeId": null,
  "progress": 65,
  "input": "https://www.douyin.com/...",
  "output": "3条复刻思路总结",
  "needBossDecision": false,
  "updatedAt": "2026-11-21T10:15:00+08:00"
}
```

### 常用状态值 (`status`)
- `idle`: 在自己工位喝茶待命
- `coordinating`: 整理汇报 / 等待老板拍板
- `browsing_web`: 从墙上抽出一张网页卡放到桌面使用（配合 `activeWebCardId`，如 `douyin`、`gemini`、`chatgpt`、`claude`、`grok`、`github`、`bilibili`、`wechat`、`agents-anywhere`）
- `operating_pc`: 跑去电脑实操区控制本地电脑（配合 `targetNodeId`，如 `node-1`、`node-2`）
- `waiting_boss`: 需要老板拍板决策

## 方式 B：本地 HTTP API / JSON 文件上报
- 直接修改 `c:\work\office\workspace\muse-state.json`，网页会自动热更新。
- 或向本地接口发送 POST 请求：`http://127.0.0.1:3789/api/muse/report`
