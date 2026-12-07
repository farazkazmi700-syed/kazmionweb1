import { createServer, request as proxyRequest } from 'node:http'
import { z } from 'zod'

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .default(3001)
  .parse(process.env.MCP_PORT)
const api = new URL(
  '/api/v1/mcp',
  process.env.MCP_API_ORIGIN ?? 'http://127.0.0.1:3000',
)
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json')
  if (request.method === 'GET' && request.url === '/health/live') {
    response.writeHead(200).end(JSON.stringify({ data: { status: 'ok' } }))
    return
  }
  if (request.url === '/mcp') {
    const headers = Object.fromEntries(
      [
        'accept',
        'authorization',
        'content-type',
        'content-length',
        'origin',
        'mcp-protocol-version',
      ].flatMap((name) =>
        request.headers[name] ? [[name, request.headers[name]]] : [],
      ),
    )
    const upstream = proxyRequest(
      api,
      { method: request.method, headers, timeout: 30_000 },
      (incoming) => {
        response.writeHead(incoming.statusCode ?? 502, incoming.headers)
        incoming.pipe(response)
      },
    )
    upstream.on('timeout', () => upstream.destroy())
    upstream.on('error', () => {
      if (!response.headersSent) response.writeHead(502)
      response.end()
    })
    response.once('close', () => upstream.destroy())
    request.pipe(upstream)
    return
  }
  response.writeHead(404).end(
    JSON.stringify({
      error: { code: 'NOT_FOUND', message: 'Endpoint unavailable.' },
    }),
  )
})
server.listen(port, '0.0.0.0')
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => server.close())
