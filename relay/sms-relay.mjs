/* global process, Buffer */

/**
 * 문자 중계 서버 — 밴디(버셀)와 솔라피 사이에 서는 작은 서버.
 *
 * 왜 있나. 솔라피는 문자 발송 키를 「직접 지정한 고정 IP」 에서만 받습니다
 * (모든 IP 허용도, 클라우드 대역도 안 됩니다). 밴디 서버는 버셀에서 돌고
 * 버셀 함수에는 고정 IP 가 없습니다. 그래서 고정 IP 가 있는 국내 서버
 * 한 대에 이 파일을 띄우고, 밴디가 솔라피 대신 여기로 보냅니다. 솔라피가
 * 보기에 요청은 이 서버의 IP 에서 옵니다.
 *
 * 하는 일은 하나입니다. 받은 요청을 솔라피의 같은 주소로 그대로 넘기고,
 * 솔라피의 답을 그대로 돌려줍니다.
 *
 *  - **솔라피 키는 여기에 없습니다.** 서명은 밴디 서버가 해서 보냅니다.
 *    이 서버가 아는 것은 밴디와 나눠 가진 중계 비밀값 하나입니다
 *  - **아무 주소나 넘기지 않습니다.** 문자 보내는 주소 둘만 받습니다.
 *    그 밖의 길은 전부 404 입니다. 열린 프록시가 되면 남이 이 서버의
 *    IP 로 무엇이든 보낼 수 있습니다
 *  - **내용을 적어 두지 않습니다.** 로그에는 시각 · 길 · 응답 코드만 남고,
 *    전화번호와 문자 내용은 남지 않습니다
 *
 * 의존하는 꾸러미가 없습니다. Node 18 이상이면 `node sms-relay.mjs` 로 돕니다.
 * 바깥에서 오는 연결은 Caddy 가 HTTPS 로 받아 이 서버(127.0.0.1)로 넘깁니다 —
 * 설치 순서는 `relay/README.md` 에 있습니다.
 *
 * 환경 변수:
 *   RELAY_SECRET  밴디와 나눠 가진 비밀값. 32자 이상. 없으면 뜨지 않습니다
 *   PORT          듣는 포트 (기본 8787)
 *   HOST          듣는 주소 (기본 127.0.0.1 — 바깥에서 바로 못 닿게)
 *   UPSTREAM      넘길 곳 (기본 https://api.solapi.com). 시험에서만 바꿉니다
 */

import http from 'node:http'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'

/** 넘겨주는 길은 이 둘뿐입니다 — 한 통, 여러 통 */
const ALLOWED = new Set(['/messages/v4/send', '/messages/v4/send-many/detail'])

/** 문자 만 통이 들어가고도 남는 크기. 그보다 큰 몸통은 받지 않습니다 */
const MAX_BODY = 4 * 1024 * 1024

const UPSTREAM_TIMEOUT_MS = 10_000

function sameSecret(given, expected) {
  const a = Buffer.from(String(given ?? ''))
  const b = Buffer.from(String(expected ?? ''))
  // 길이가 다르면 timingSafeEqual 이 던집니다. 길이는 감출 값이 아닙니다
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too_large'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function reply(res, status, json) {
  const body = JSON.stringify(json)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

/**
 * 중계 서버를 만듭니다. 듣기 시작하지는 않습니다 — 시험이 포트를 골라 띄웁니다.
 */
export function createRelay({ secret, upstream = 'https://api.solapi.com', log = console.log } = {}) {
  if (!secret || String(secret).length < 32) {
    throw new Error('RELAY_SECRET 은 32자 이상이어야 합니다')
  }
  const base = String(upstream).replace(/\/+$/, '')

  return http.createServer(async (req, res) => {
    const path = (req.url || '').split('?')[0]
    let status = 500
    try {
      // 살아 있는지만 답합니다. 비밀값 없이 볼 수 있지만 알려 주는 것이 없습니다
      if (req.method === 'GET' && path === '/health') {
        status = 200
        return reply(res, status, { ok: true })
      }

      // 비밀값이 틀린 요청에는 어떤 길이 있는지도 알려 주지 않습니다
      if (!sameSecret(req.headers['x-relay-secret'], secret)) {
        status = 404
        return reply(res, status, { ok: false, error: 'not_found' })
      }
      if (req.method !== 'POST' || !ALLOWED.has(path)) {
        status = 404
        return reply(res, status, { ok: false, error: 'not_found' })
      }
      const auth = req.headers.authorization
      if (!auth) {
        status = 400
        return reply(res, status, { ok: false, error: 'missing_authorization' })
      }

      const body = await readBody(req)
      const out = await fetch(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth },
        body,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
      const text = await out.text()
      status = out.status
      res.writeHead(status, {
        'Content-Type': out.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(text)
    } catch (error) {
      // 솔라피에 못 닿았거나 몸통이 너무 큽니다. 내용은 적지 않습니다
      status = error?.status || 502
      if (!res.headersSent) reply(res, status, { ok: false, error: status === 413 ? 'too_large' : 'upstream_failed' })
      else res.end()
    } finally {
      if (path !== '/health') log(`${new Date().toISOString()} ${req.method} ${path} ${status}`)
    }
  })
}

// `node sms-relay.mjs` 로 바로 띄웠을 때만 듣습니다 (시험이 import 할 때는 아닙니다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8787
  const host = process.env.HOST || '127.0.0.1'
  let server
  try {
    server = createRelay({ secret: process.env.RELAY_SECRET, upstream: process.env.UPSTREAM })
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  server.listen(port, host, () => console.log(`문자 중계 서버가 ${host}:${port} 에서 듣습니다`))
}
