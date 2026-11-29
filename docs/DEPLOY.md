# 部署与自动更新（Netlify）

站点托管在 Netlify，域名 `https://dsh.pipelang.cn`，**不再依赖 GitHub Pages**。

## 架构

```
Windows 计划任务（每天 08:17，本机）
  └─ refresh-netlify.cmd
       └─ scripts/deploy-netlify.mjs
            ├─ scripts/harvest.mjs        抓 npm（搜索 + registry 详情 + 关注名单补齐）
            ├─ scripts/build-site.mjs     生成 site/（SITE_URL=https://dsh.pipelang.cn）
            ├─ scripts/make-zip.ps1       打包（强制正斜杠路径）
            └─ Netlify REST API           上传 zip → 等待 deploy ready
```

产物：`site/`（静态站）、`dsh-plugins-site.zip`、`logs/refresh-*.log`（保留 30 天）。

## 关键配置

| 项 | 值 / 位置 |
|---|---|
| Netlify 站点 | `dshcjsc`（id `5fdf6bd2-68f5-4736-8e11-c1ed30aa046b`），自定义域名 `dsh.pipelang.cn` |
| 令牌 | `.netlify-token`（已 gitignore）或环境变量 `NETLIFY_AUTH_TOKEN` |
| 计划任务名 | `DSH-Plugin-Site-Refresh` |
| 运行条件 | 每天 08:17，**仅当前用户登录时运行**（Interactive only） |
| 日志 | `logs/refresh-YYYY-MM-DD_HHmm.log`，自动清理 30 天前 |

## 手动操作

```cmd
rem 完整流程（采集 + 构建 + 部署）
refresh-netlify.cmd

rem 只构建不部署（本地预览 / 检查产物）
node scripts/build-site.mjs

rem 指定其它域名构建（换域名时）
set SITE_URL=https://新域名
node scripts/build-site.mjs
```

## 计划任务管理

```cmd
schtasks /Query  /TN "DSH-Plugin-Site-Refresh" /FO LIST
schtasks /Run    /TN "DSH-Plugin-Site-Refresh"
schtasks /Change /TN "DSH-Plugin-Site-Refresh" /ST 09:00
schtasks /Delete /TN "DSH-Plugin-Site-Refresh" /F
```

## 故障排查

| 现象 | 排查 |
|---|---|
| 日志里 `401` | 令牌失效或被撤销 → 重新生成，写入 `.netlify-token` |
| 日志里 `Enospc` / 磁盘满 | 清 `logs/`、`dsh-plugins-site.zip` |
| 站点出现 404 / 样式丢失 | 检查 zip 是否用 `scripts/make-zip.ps1` 打的（反斜杠路径会让 Netlify 把整条路径当文件名） |
| 数据没更新 | 看日志里 harvest 段是否 `[abort]`（限流守卫会保留上一份 catalog 而不是覆盖） |
| 部署 ready 但页面是旧版 | Netlify CDN 缓存，等 1 分钟或强刷 |

## 与 GitHub 的关系

仓库里仍保留旧的 GitHub Actions 工作流（`harvest` / `deploy-site` / `deploy-retry`）。它们部署到 GitHub Pages，与 Netlify 无关；如果不再使用 GitHub，可直接删除这些工作流文件，或把仓库归档。**本地自动化不依赖 GitHub**。
