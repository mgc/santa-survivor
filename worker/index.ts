import type { D1Database, RateLimit } from '@cloudflare/workers-types'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { collect, isPacket } from './collect.ts'
import { dashboard } from './dashboard.ts'
import { filters, report } from './report.ts'
import { trailerResponse } from './trailer.ts'

export type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ANALYTICS: D1Database
  EVENTS_LIMIT: RateLimit
  ANALYTICS_TEAM?: string
  ANALYTICS_AUD?: string
}

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
}
const empty = (status: number) => new Response(null, { status, headers: privateHeaders })
const site = 'https://santa.horse'
let keys: { issuer: string; jwks: ReturnType<typeof createRemoteJWKSet> } | undefined

async function authorized(request: Request, env: Env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  const { ANALYTICS_TEAM: team, ANALYTICS_AUD: audience } = env
  if (!token || !team || !/^[a-z0-9-]+$/.test(team) || !audience) return false
  const issuer = `https://${team}.cloudflareaccess.com`
  try {
    if (keys?.issuer !== issuer) {
      keys = { issuer, jwks: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)) }
    }
    const { payload } = await jwtVerify(token, keys.jwks, {
      algorithms: ['RS256'],
      issuer,
      audience,
      requiredClaims: ['exp', 'iat'],
    })
    return payload.type === 'app'
  } catch {
    return false
  }
}

async function ingest(request: Request, url: URL, env: Env, now: number) {
  if (request.method !== 'POST') return empty(405)
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
  if ((!local && url.origin !== site) || request.headers.get('Origin') !== url.origin)
    return empty(403)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return empty(415)
  const length = request.headers.get('Content-Length')
  if (
    !length ||
    !Number.isSafeInteger(+length) ||
    +length > 4096 ||
    request.headers.has('Content-Encoding')
  )
    return empty(413)
  // Used only by the edge limiter. Do not include transport identifiers in D1.
  const { success } = await env.EVENTS_LIMIT.limit({
    key: request.headers.get('CF-Connecting-IP') ?? 'local',
  })
  if (!success) return empty(429)
  const packet = await request.json().catch(() => null)
  if (!isPacket(packet)) return empty(400)
  const { cf } = request as Request & { cf?: { country?: string } }
  const country = cf?.country && /^[A-Z]{2}$/.test(cf.country) ? cf.country : 'XX'
  await collect(env.ANALYTICS, packet, country, now)
  return empty(204)
}

// Cloudflare serves all matching assets directly except the trailer.
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    const now = Math.floor(Date.now() / 1000)
    try {
      if (url.pathname === '/santa-survivor-trailer.mp4')
        return await trailerResponse(request, await env.ASSETS.fetch(request))
      if (url.pathname === '/api/events') return await ingest(request, url, env, now)
      if (
        url.origin !== site ||
        url.pathname !== '/admin/analytics' ||
        request.method !== 'GET' ||
        !(await authorized(request, env))
      )
        return empty(404)
      const range = filters(url.searchParams, now)
      const data = await report(env.ANALYTICS, range)
      return new Response(dashboard(data, range), {
        headers: { ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8' },
      })
    } catch {
      // Missing migrations, quotas and outages must never expose database details.
      return empty(503)
    }
  },
}
