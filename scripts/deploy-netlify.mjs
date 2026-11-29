#!/usr/bin/env node
/**
 * 采集 → 构建 → 打包 → 部署到 Netlify（纯 HTTP API，不需要 Netlify CLI / npm）
 *
 * 用法：
 *   node scripts/deploy-netlify.mjs --domain=https://plugins.example.com --site=dsh-plugins
 *
 * 需要的环境变量（或用 .netlify-token 文件）：
 *   NETLIFY_AUTH_TOKEN   Netlify 个人访问令牌
 *
 * 可选参数：
 *   --site=名字          站点名（不存在会用该名字创建）；也可用 NETLIFY_SITE_ID
 *   --domain=URL         写进 canonical / OG / sitemap / 徽章 的站点根地址
 *   --harvest            部署前先跑一次 npm 采集（默认跑）
 *   --no-harvest         跳过采集，只用现有 data/
 *   --dry                只构建和打包，不部署
 */
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReadStream } from 'node:fs'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const arg = (name, fallback = null) => {
  const prefix = `--${name}=`
  const found = process.argv.find((value) => value.startsWith(prefix))
  return found ? found.slice(prefix.length) : fallback
}
const has = (flag) => process.argv.includes(flag)

const TOKEN = process.env.NETLIFY_AUTH_TOKEN ?? (existsSync(join(ROOT, '.netlify-token'))
  ? (await readFile(join(ROOT, '.netlify-token'), 'utf8')).trim()
  : null)
const SITE_NAME = arg('site', 'dsh-plugins')
const SITE_ID = process.env.NETLIFY_SITE_ID ?? arg('site-id', null)
const DOMAIN = arg('domain', process.env.SITE_URL ?? 'https://dsh.pipelang.cn')
const DO_HARVEST = !has('--no-harvest')
const DRY = has('--dry')

if (!TOKEN && !DRY) {
  console.error('缺少 NETLIFY_AUTH_TOKEN（或项目根目录的 .netlify-token 文件）')
  process.exit(2)
}

const NETLIFY = 'https://api.netlify.com/api/v1'
const headers = { authorization: `Bearer ${TOKEN}`, 'user-agent': 'dsh-plugin-market' }
const step = (message) => console.log(`\n▸ ${message}`)

// 1) 采集：与 .github/workflows/harvest.yml 保持同一条链路
//    harvest（npm）→ harvest-github（仓库）→ snapshot（当日快照）→ weekly（周报）→ build-market（市场索引）
//    任一步失败都只警告、不中断：保留上一份数据，站点仍能更新。
const PIPELINE = [
  ['scripts/harvest.mjs', '采集 npm 数据'],
  ['scripts/harvest-github.mjs', '采集 GitHub 仓库'],
  ['scripts/snapshot.mjs', '写当日快照'],
  ['scripts/weekly.mjs', '生成周报'],
  ['scripts/build-market.mjs', '重建市场索引'],
]
if (DO_HARVEST) {
  for (const [script, label] of PIPELINE) {
    step(label)
    const started = Date.now()
    try {
      execFileSync(process.execPath, [join(ROOT, script)], { stdio: 'inherit', cwd: ROOT })
      console.log(`  ok (${((Date.now() - started) / 1000).toFixed(1)}s)`)
    } catch (error) {
      console.warn(`  跳过（失败不阻塞部署）：${error.message}`)
    }
  }
} else {
  step('跳过采集（--no-harvest）')
}

// 2) 构建
step(`构建站点${DOMAIN ? `（SITE_URL=${DOMAIN}）` : '（使用默认 SITE_URL）'}`)
execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-site.mjs')], {
  stdio: 'inherit',
  cwd: ROOT,
  env: { ...process.env, ...(DOMAIN ? { SITE_URL: DOMAIN } : {}) },
})

// 3) 打包
const zipPath = join(ROOT, 'dsh-plugins-site.zip')
step('打包 site/ → zip')
if (existsSync(zipPath)) await rm(zipPath, { force: true })
execFileSync('powershell', [
  '-NoProfile', '-ExecutionPolicy', 'Bypass',
  '-File', join(ROOT, 'scripts', 'make-zip.ps1'),
  '-Source', join(ROOT, 'site'),
  '-Destination', zipPath,
], { stdio: 'inherit' })
console.log(`  zip: ${zipPath}`)

if (DRY) {
  console.log('\n[dry] 已构建并打包，未部署')
  process.exit(0)
}

// 4) 找/建站点
step(`解析 Netlify 站点（${SITE_ID ?? SITE_NAME}）`)
let site = null
if (SITE_ID) {
  const res = await fetch(`${NETLIFY}/sites/${SITE_ID}`, { headers })
  if (res.ok) site = await res.json()
} else {
  const res = await fetch(`${NETLIFY}/sites?name=${encodeURIComponent(SITE_NAME)}`, { headers })
  const list = res.ok ? await res.json() : []
  site = Array.isArray(list) ? list.find((item) => item.name === SITE_NAME) ?? list[0] ?? null : null
}
if (!site) {
  // 拖拽部署的站点名是随机的：按自定义域名反查
  const all = await fetch(`${NETLIFY}/sites?per_page=100`, { headers })
  const list = all.ok ? await all.json() : []
  const host = DOMAIN ? new URL(DOMAIN).host : null
  site = (Array.isArray(list) ? list : []).find((item) =>
    host && (item.custom_domain === host || (item.domain_aliases ?? []).includes(host)),
  ) ?? null
  if (site) console.log(`  按域名 ${host} 匹配到站点 ${site.name}`)
}
if (!site) {
  console.log(`  站点不存在，创建 ${SITE_NAME}`)
  const res = await fetch(`${NETLIFY}/sites`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ name: SITE_NAME }),
  })
  if (!res.ok) {
    console.error('创建站点失败:', res.status, (await res.text()).slice(0, 300))
    process.exit(1)
  }
  site = await res.json()
}
console.log(`  站点: ${site.name} (${site.id}) · ${site.ssl_url ?? site.url}`)

// 5) 上传 zip 部署
step('上传部署')
const zipBuffer = await readFile(zipPath)
// 上传带重试：Netlify 在上一次部署仍在处理时常返回 422/5xx，等一下重试即可
let deploy = null
for (let attempt = 1; attempt <= 3 && !deploy; attempt++) {
  const deployRes = await fetch(`${NETLIFY}/sites/${site.id}/deploys`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/zip' },
    body: zipBuffer,
  })
  if (deployRes.ok) {
    deploy = await deployRes.json()
    break
  }
  const detail = (await deployRes.text()).slice(0, 300)
  console.warn(`  上传失败（第 ${attempt}/3 次，HTTP ${deployRes.status}）：${detail}`)
  if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 15000))
}
if (!deploy) {
  console.error('部署失败：重试 3 次仍未成功')
  process.exit(1)
}
console.log(`  deploy ${deploy.id} 状态 ${deploy.state}`)

// 6) 等就绪
step('等待部署完成')
for (let i = 0; i < 40; i++) {
  await new Promise((resolve) => setTimeout(resolve, 3000))
  const res = await fetch(`${NETLIFY}/deploys/${deploy.id}`, { headers })
  if (!res.ok) continue
  deploy = await res.json()
  process.stdout.write(`  ${deploy.state}\n`)
  if (deploy.state === 'ready') break
  if (deploy.state === 'error') {
    console.error('部署出错:', deploy.error_message)
    process.exit(1)
  }
}

const url = DOMAIN ?? deploy.ssl_url ?? deploy.deploy_ssl_url ?? site.ssl_url
console.log(`\n完成：${url}`)
await writeFile(join(ROOT, '.netlify-last-deploy.json'), JSON.stringify({
  at: new Date().toISOString(),
  site: site.name,
  siteId: site.id,
  deployId: deploy.id,
  state: deploy.state,
  url,
}, null, 2) + '\n', 'utf8')
