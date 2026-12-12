import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { createApi, type ApiConfig } from './api.ts'

/** Plain Node handler for /api/*, usable by Vite (dev and preview) or any Node server. */
export function nodeHandler(cfg: ApiConfig) {
  const api = createApi(cfg)
  return async (req: IncomingMessage, res: ServerResponse, next?: () => void) => {
    const url = new URL(req.url ?? '/', 'http://local')
    if (!url.pathname.startsWith('/api/')) return next?.()
    let body: unknown = undefined
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks: Buffer[] = []
      let size = 0
      for await (const c of req) {
        size += (c as Buffer).length
        if (size > 5_000_000) { res.statusCode = 413; return res.end('{"error":"Too big"}') }
        chunks.push(c as Buffer)
      }
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {} } catch { res.statusCode = 400; return res.end('{"error":"Bad JSON"}') }
    }
    const out = await api.handle({
      method: req.method ?? 'GET',
      path: url.pathname.slice(4),
      headers: req.headers as Record<string, string | undefined>,
      body,
      ip: req.socket.remoteAddress ?? '',
    })
    res.statusCode = out.status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    for (const [k, v] of Object.entries(out.headers ?? {})) res.setHeader(k, v)
    res.end(out.body === undefined ? '' : JSON.stringify(out.body))
  }
}

/** Serves the Kashalo API from the Vite dev and preview servers. */
export function kashaloApi(env: Record<string, string>): Plugin {
  const cfg: ApiConfig = {
    dataFile: resolve(env.KASHALO_DATA_FILE || 'server/.data/kashalo.json'),
    mail: { resendKey: env.RESEND_API_KEY || '', from: env.MAIL_FROM || '', outbox: resolve('server/.data/outbox.log') },
    googleClientId: env.VITE_GOOGLE_CLIENT_ID || '',
    appUrl: env.VITE_APP_URL || 'http://localhost:5173',
  }
  let handler: ReturnType<typeof nodeHandler> | null = null
  const get = () => (handler ??= nodeHandler(cfg))
  return {
    name: 'kashalo-api',
    configureServer(server) { server.middlewares.use((req, res, next) => void get()(req, res, next)) },
    configurePreviewServer(server) { server.middlewares.use((req, res, next) => void get()(req, res, next)) },
  }
}
