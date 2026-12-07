/* global __ENV */
import http from 'k6/http'
import { check, sleep } from 'k6'

const origin = 'http://localhost:5173'
const base = __ENV.QA_API + '/api/v1'
const searches = [
  ['keywords', '/keywords/search?q=ceramic%20mug'],
  ['products', '/products/search?q=ceramic%20mug'],
  ['shops', '/market-shops/search?q=juniper'],
]

export const options = {
  vus: 2,
  duration: '12s',
  thresholds: {
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
    'http_req_duration{search:keywords}': ['p(95)<400'],
    'http_req_duration{search:products}': ['p(95)<400'],
    'http_req_duration{search:shops}': ['p(95)<400'],
  },
}

export function setup() {
  const result = http.post(
    base + '/auth/login',
    JSON.stringify({ email: __ENV.QA_EMAIL, password: __ENV.QA_PASSWORD }),
    { headers: { Origin: origin, 'Content-Type': 'application/json' } },
  )
  if (result.status !== 200) throw new Error('Demo login failed')
  const token = result.json('data.accessToken')
  const headers = { Authorization: 'Bearer ' + token }
  for (const [, route] of searches) {
    if (http.get(base + route, { headers }).status !== 200)
      throw new Error('Demo search warm-up failed')
  }
  return { headers }
}

export default function ({ headers }) {
  for (const [search, route] of searches) {
    const response = http.get(base + route, { headers, tags: { search } })
    check(response, {
      'search returns rows': (reply) =>
        reply.status === 200 && Array.isArray(reply.json('data.rows')),
    })
  }
  sleep(1)
}
