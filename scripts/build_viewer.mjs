// Sinh docs/viewer/*.html: bản đọc offline của các tài liệu Markdown (ảnh SVG nhúng sẵn, không cần CDN/mạng).
// Chạy: node scripts/build_viewer.mjs   (cần: cd .claude/scratch/vb && npm i marked@12.0.2; thư mục đó nằm trong .gitignore)
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname, resolve, basename, extname } from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { marked } = require(resolve('.claude/scratch/vb/node_modules/marked'))

const ROOTS = ['docs/analysis', 'docs/models', 'docs/requirements', 'docs/architecture', 'docs/design', 'docs/plan', 'docs/reviews']
const OUT = 'docs/viewer'
mkdirSync(OUT, { recursive: true })
const files = []
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : extname(p) === '.md' && files.push(p) } }
ROOTS.filter(existsSync).forEach(walk)
const outName = f => basename(f, '.md') + '.html'
const known = new Set(files.map(f => resolve(f)))

const CSS = `body{font:15px/1.6 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#222}
table{border-collapse:collapse;display:block;overflow:auto}td,th{border:1px solid #ccc;padding:4px 8px;vertical-align:top}
th{background:#f3f3f3}pre{background:#f6f6f6;padding:10px;overflow:auto}code{font-size:13px}
img{max-width:100%;height:auto;background:#fff;border:1px solid #ddd}
@media (prefers-color-scheme:dark){body{background:#161616;color:#ddd}th{background:#222}td,th{border-color:#444}pre{background:#222}a{color:#8ab4f8}}`

for (const f of files) {
  const dir = dirname(f)
  const renderer = new marked.Renderer()
  renderer.image = (href, title, text) => {
    const p = resolve(dir, decodeURIComponent(href.split('#')[0]))
    if (/^https?:/.test(href) || !existsSync(p)) return `<img alt="${text}" src="${href}">`
    const ext = extname(p).toLowerCase()
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'image/jpeg'
    return `<img alt="${text}" src="data:${mime};base64,${readFileSync(p).toString('base64')}">`
  }
  renderer.link = (href, title, text) => {
    const [path, hash = ''] = href.split('#')
    if (path && !/^[a-z]+:/i.test(path) && extname(path) === '.md' && known.has(resolve(dir, path)))
      return `<a href="${outName(path)}${hash ? '#' + hash : ''}">${text}</a>`
    return `<a href="${href}">${text}</a>`
  }
  const body = marked.parse(readFileSync(f, 'utf8'), { renderer, gfm: true })
  writeFileSync(join(OUT, outName(f)), `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${basename(f, '.md')}</title><style>${CSS}</style></head><body>${body}</body></html>`)
}
const rows = files.sort().map(f => `<li><a href="${outName(f)}">${f.split(String.fromCharCode(92)).join('/')}</a></li>`).join('')
writeFileSync(join(OUT, 'index.html'), `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Tài liệu</title><style>${CSS}</style></head><body><h1>Tài liệu Smart Apartment (bản đọc offline)</h1><ul>${rows}</ul><p>Sinh bởi scripts/build_viewer.mjs; không sửa tay.</p></body></html>`)
console.log(files.length, 'tệp →', OUT)
