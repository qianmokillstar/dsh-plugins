import { createHash } from 'node:crypto'

const A = { name: 'GitHub Pages', base: 'https://qianmokillstar.github.io/dsh-plugins' }
const B = { name: 'Netlify', base: 'https://dsh.pipelang.cn' }
const paths = ['/', '/rp.html', '/fix.html', '/verifications.html', '/badges.html', '/feedback.html', '/p/dsh-mnemon.html', '/assets/style.css', '/index.json', '/verifications.json', '/sitemap.xml']

const fetchText = async (url) => {
  const res = await fetch(url, { headers: { 'user-agent': 'dsh-market' }, signal: AbortSignal.timeout(45000) })
  const buf = Buffer.from(await res.arrayBuffer())
  return { status: res.status, buf }
}
const normalize = (buf) => buf.toString('utf8')
  .replace(/https:\/\/(qianmokillstar\.github\.io\/dsh-plugins|dsh\.pipelang\.cn)/gu, 'https://SITE')
  .replace(/\r\n/gu, '\n')

console.log('path'.padEnd(22), 'GH'.padEnd(6), 'NF'.padEnd(6), 'GH 字节'.padEnd(10), 'NF 字节'.padEnd(10), '内容一致')
for (const path of paths) {
  const [a, b] = await Promise.all([fetchText(A.base + path), fetchText(B.base + path)])
  const ha = createHash('sha256').update(normalize(a.buf)).digest('hex').slice(0, 8)
  const hb = createHash('sha256').update(normalize(b.buf)).digest('hex').slice(0, 8)
  const same = ha === hb ? '是' : `否 (${ha}/${hb})`
  console.log(
    path.padEnd(22),
    String(a.status).padEnd(6),
    String(b.status).padEnd(6),
    String(a.buf.length).padEnd(10),
    String(b.buf.length).padEnd(10),
    same,
  )
}

// 数据层面的差异
const [va, vb] = await Promise.all([fetchText(`${A.base}/verifications.json`), fetchText(`${B.base}/verifications.json`)])
const ja = JSON.parse(va.buf.toString('utf8'))
const jb = JSON.parse(vb.buf.toString('utf8'))
console.log('\n核验条数   GH:', ja.count, ' NF:', jb.count)
console.log('generatedAt GH:', ja.generatedAt, ' NF:', jb.generatedAt)
console.log('site 字段   GH:', ja.site, ' NF:', jb.site)
const namesA = ja.entries.map((e) => e.name).sort().join(',')
const namesB = jb.entries.map((e) => e.name).sort().join(',')
console.log('条目集合一致:', namesA === namesB ? '是' : '否')

const [ia, ib] = await Promise.all([fetchText(`${A.base}/index.json`), fetchText(`${B.base}/index.json`)])
try {
  const x = JSON.parse(ia.buf.toString('utf8'))
  const y = JSON.parse(ib.buf.toString('utf8'))
  const cx = (x.plugins ?? x.entries ?? []).length
  const cy = (y.plugins ?? y.entries ?? []).length
  console.log('目录条目   GH:', cx, ' NF:', cy)
} catch (error) {
  console.log('index.json 解析失败:', error.message)
}
