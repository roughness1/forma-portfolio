import { createRemoteJWKSet, jwtVerify, base64url } from 'jose'
import type { Config, Store } from './api'
const issuer = 'https://oauth.telegram.org'
const jwks = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
const sessionName = '__Host-forma'
const attemptName = '__Host-forma-login'
const random = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)))
const sha = async (s: string) =>
  base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
const cookie = (name: string, value: string, ttl: number) =>
  name + '=' + value + '; Path=/; Max-Age=' + ttl + '; HttpOnly; Secure; SameSite=Lax'
const read = (r: Request, key: string) =>
  r.headers
    .get('cookie')
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(key + '='))
    ?.slice(key.length + 1)
export type Account = { owner: string; user: string; username?: string | null }
export async function browserUser(r: Request, db: Store) {
  const token = read(r, sessionName)
  if (!token) return
  return (
    await db.all<Account>(
      'SELECT owner,user,username FROM browser_sessions WHERE hash=? AND expires>?',
      await sha(token),
      Date.now(),
    )
  )[0]
}
export async function login(r: Request, env: Config, db: Store) {
  const { origin, pathname, searchParams } = new URL(r.url)
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' })
  const redirect = (to: string) => {
    headers.set('Location', to)
    return new Response(null, { status: 303, headers })
  }
  const clear = async () => {
    const token = read(r, sessionName)
    if (token) await db.run('DELETE FROM browser_sessions WHERE hash=?', await sha(token))
    headers.append('Set-Cookie', cookie(sessionName, '', 0))
  }
  if (pathname === '/api/auth/logout' && r.method === 'POST' && r.headers.get('origin') === origin) {
    await clear()
    return Response.json({ ok: true }, { headers })
  }
  if (r.method !== 'GET' || !['/api/auth/start', '/api/auth/callback'].includes(pathname))
    return new Response(null, { status: 404 })
  const id = env.OIDC_CLIENT_ID,
    secret = env.OIDC_CLIENT_SECRET
  if (
    !id ||
    !secret ||
    !env.APP_URL ||
    new URL(env.APP_URL).origin !== origin ||
    !origin.startsWith('https://') ||
    !env.BOT_TOKEN?.startsWith(id + ':')
  )
    return redirect('/?login=setup')
  const callback = origin + '/api/auth/callback'
  if (pathname === '/api/auth/start') {
    const verifier = random(),
      state = random()
    const now = Date.now()
    await db.run('DELETE FROM login_attempts WHERE expires<=?', now)
    await db.run('DELETE FROM browser_sessions WHERE expires<=?', now)
    await db.run(
      'INSERT INTO login_attempts VALUES(?,?)',
      await sha(state + ':' + verifier),
      now + 600000,
    )
    headers.append('Set-Cookie', cookie(attemptName, verifier, 600))
    const params = new URLSearchParams({
      client_id: id,
      redirect_uri: callback,
      response_type: 'code',
      scope: 'openid profile',
      state,
      nonce: await sha('nonce:' + verifier),
      code_challenge: await sha(verifier),
      code_challenge_method: 'S256',
    })
    return redirect(issuer + '/auth?' + params)
  }
  const verifier = read(r, attemptName),
    state = searchParams.get('state'),
    code = searchParams.get('code')
  headers.append('Set-Cookie', cookie(attemptName, '', 0))
  if (searchParams.get('error') === 'access_denied') return redirect('/?login=cancelled')
  if (!code || !state) return redirect('/?login=failed')
  if (
    !verifier ||
    !(await db.run(
      'DELETE FROM login_attempts WHERE hash=? AND expires>?',
      await sha(state + ':' + verifier),
      Date.now(),
    ))
  )
    return redirect('/?login=expired')
  let stage = 'exchange'
  try {
    const res = await fetch(issuer + '/token', {
      method: 'POST',
      // Workers with compatibility_date 2026-03-01 reject redirect: 'error'.
      // Never forward the Basic credentials or the authorization code to a redirect.
      redirect: 'manual',
      signal: AbortSignal.timeout(9000),
      headers: {
        Authorization: 'Basic ' + btoa(id + ':' + secret),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: callback,
        client_id: id,
      }),
    })
    if (!res.ok) return redirect('/?login=exchange')
    const { id_token } = (await res.json()) as { id_token: string }
    stage = 'verification'
    const { payload: p } = await jwtVerify(id_token, jwks, {
      issuer,
      audience: id,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
      maxTokenAge: 600,
      clockTolerance: 15,
    })
    if (
      p.nonce !== (await sha('nonce:' + verifier)) ||
      typeof p.sub !== 'string' ||
      !p.sub ||
      !/^[1-9]\d{0,15}$/.test(String(p.id)) ||
      !Number.isSafeInteger(Number(p.id)) ||
      !['string', 'number'].includes(typeof p.id)
    )
      throw Error()
    const owner = String(p.id)
    stage = 'session'
    if (env.CLOSED !== '0' && !(await db.all('SELECT 1 FROM members WHERE owner=?', owner)).length)
      return redirect('/?login=invite')
    const token = random(),
      ttl = 7 * 86400
    const prior = read(r, sessionName)
    if (prior) await db.run('DELETE FROM browser_sessions WHERE hash=?', await sha(prior))
    await db.run(
      'INSERT INTO browser_sessions VALUES(?,?,?,?,?)',
      await sha(token),
      owner,
      String(p.name ?? '').slice(0, 128),
      String(p.preferred_username ?? '').slice(0, 64),
      Date.now() + ttl * 1000,
    )
    headers.append('Set-Cookie', cookie(sessionName, token, ttl))
    return redirect('/')
  } catch {
    return redirect('/?login=' + stage)
  }
}
