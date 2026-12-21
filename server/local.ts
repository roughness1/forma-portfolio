import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { createServer as vite } from 'vite'
import { sqlite } from './sqlite'
import { api } from './api'
mkdirSync('.local', { recursive: true })
const db = sqlite(process.env.FORMA_DB || '.local/dev-v2.sqlite')
const port = Number(process.env.PORT || 5173)
const server = createServer()
const dev = await vite({
  server: {
    middlewareMode: true,
    hmr: { server },
    fs: {
      deny: [
        '**/.local/**',
        '**/wrangler*.jsonc*',
        '**/.wrangler/**',
        '**/.dev.vars*',
        '**/.env*',
        '**/.git/**',
        '**/*.sqlite*',
        '**/*.pem',
      ],
    },
  },
})
server.on('request', async (req, res) => {
  const port = req.socket.localPort
  const host = req.headers.host
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(host || '')) {
    res.writeHead(403).end()
    return
  }
  if (!req.url?.startsWith('/api/')) return dev.middlewares(req, res)
  if (req.headers.origin && req.headers.origin !== 'http://' + host) {
    res.writeHead(403).end()
    return
  }
  try {
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const r = new Request('http://' + host + req.url, {
      headers,
      method: req.method,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    })
    const demo = headers.get('X-Demo')
    const local =
      demo && /^[a-z0-9_-]{1,32}$/i.test(demo) ? { owner: 'demo-' + demo, user: 'Демо' } : undefined
    const response = await api(r, { CLOSED: '0', OFF_CONTACT: process.env.OFF_CONTACT }, db, local)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(500).end()
  }
})
server.listen(port, '127.0.0.1', () => {
  const addr = server.address()
  if (addr && typeof addr !== 'string') console.log('Дневник • http://127.0.0.1:' + addr.port)
})
