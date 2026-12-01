import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

const email =
  process.env.MOCK_GOOGLE_EMAIL ?? 'sellerscope.google.fixture@gmail.com'
const issuer = 'http://127.0.0.1:4510'
const client = 'sellerscope-e2e'
const callback = 'http://localhost:4173/api/v1/auth/google/callback'
const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwk = { ...(await exportJWK(publicKey)), kid: 'fixture', alg: 'RS256' }
const pending = new Map()

createServer(async (request, response) => {
  const url = new URL(request.url, issuer)
  const send = (status, data) =>
    response
      .writeHead(status, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(data))
  if (url.pathname === '/health') return send(200, { status: 'ok' })
  if (url.pathname === '/jwks') return send(200, { keys: [jwk] })
  if (url.pathname === '/authorize') {
    const params = url.searchParams
    if (
      params.get('redirect_uri') !== callback ||
      params.get('client_id') !== client ||
      params.get('code_challenge_method') !== 'S256' ||
      !params.get('state') ||
      !params.get('nonce')
    )
      return send(400, { error: 'invalid_request' })
    const code = randomUUID()
    pending.set(code, {
      nonce: params.get('nonce'),
      challenge: params.get('code_challenge'),
    })
    const redirect = new URL(callback)
    redirect.search = new URLSearchParams({
      code,
      state: params.get('state'),
    }).toString()
    return response.writeHead(302, { Location: redirect.href }).end()
  }
  if (url.pathname === '/token' && request.method === 'POST') {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const fields = new URLSearchParams(Buffer.concat(chunks).toString())
    const code = fields.get('code')
    const saved = pending.get(code)
    pending.delete(code)
    const challenge = createHash('sha256')
      .update(fields.get('code_verifier') ?? '')
      .digest('base64url')
    if (
      !saved ||
      challenge !== saved.challenge ||
      fields.get('client_id') !== client ||
      fields.get('client_secret') !== 'e2e-fixture' ||
      fields.get('redirect_uri') !== callback
    )
      return send(400, { error: 'invalid_grant' })
    const token = await new SignJWT({
      email,
      email_verified: true,
      nonce: saved.nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
      .setIssuer(issuer)
      .setAudience(client)
      .setSubject(createHash('sha256').update(email).digest('hex'))
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
    return send(200, { id_token: token })
  }
  send(404, { error: 'not_found' })
}).listen(4510, '127.0.0.1')
