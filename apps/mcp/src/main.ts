import { createServer } from 'node:http'
import { z } from 'zod'

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .default(3001)
  .parse(process.env.MCP_PORT)
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json')
  if (request.method === 'GET' && request.url === '/health/live') {
    response.writeHead(200).end(JSON.stringify({ data: { status: 'ok' } }))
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
