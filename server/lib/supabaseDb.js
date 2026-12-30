/**
 * 슈퍼베이스(포스트그레스)를 파이어스토어처럼 보이게 하는 어댑터.
 *
 * 서버는 파이어스토어 모양으로 7,975줄입니다. 부르는 자리를 전부 고쳐
 * 쓰면 오래 걸리고, 한 군데만 틀려도 운영에서 조용히 빕니다. 그래서
 * 모양을 그대로 두고 밑을 바꿉니다.
 *
 * 실제로 쓰는 것은 좁습니다 (세어 봤습니다):
 *   collection/get 158, doc 110, set 82, where 37, delete 25,
 *   update 18, runTransaction 14, limit 9, batch 9, add 7,
 *   getAll 3, orderBy 2. 하위 모음 없음.
 *
 * supabase-js 가 아니라 `pg` 를 씁니다. supabase-js 는 REST 라
 * 트랜잭션이 안 되는데, 우리는 열네 군데서 씁니다 — 예매 자리 세기처럼
 * 둘이 동시에 들어오면 틀려지는 자리들입니다.
 *
 * 날짜: Date 를 ISO 글자로 적습니다. bandyCore 의 toMillis 가 글자도
 * 읽으므로 (Date.parse) 읽는 쪽은 그대로입니다.
 */

let pg = null
let pool = null

async function getPool() {
  if (pool) return pool
  if (!pg) pg = await import('pg')
  const { SUPABASE_DB_URL: url, SUPABASE_POOL_MAX: poolMax } = process.env
  if (!url) throw new Error('SUPABASE_DB_URL 이 없습니다')
  pool = new pg.default.Pool({
    connectionString: url,
    /*
      연결 수.

      하나로 두었습니다. 그런데 버셀 함수 하나는 요청 여럿을 같이 받아서,
      예매가 몰리면 모든 요청이 연결 하나 앞에 줄을 섰습니다. 트랜잭션이
      연결을 쥔 채 그 안에서 바깥 읽기를 하나만 해도 영영 기다렸습니다.

      셋으로 둡니다. 「Session pooler」 는 함수 수 × 셋만큼 연결을 붙잡으므로,
      슈퍼베이스의 연결 한도(Settings → Database → Pool size)와 같이 봐야
      합니다. 시험용 프로젝트에서 재 보고 SUPABASE_POOL_MAX 로 맞춥니다.
    */
    max: Number(poolMax) || 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl: { rejectUnauthorized: false },
  })
  return pool
}

/**
 * 표 이름은 우리가 적은 것만 받습니다 — 밖에서 온 글자를 넣지 않습니다.
 * 옮기기(`scripts/migrate-to-supabase.mjs`)와 시험이 이 목록을 같이 씁니다.
 */
export const SUPABASE_TABLES = [
  'clubs', 'clubEvents', 'clubMembers', 'clubJoins', 'clubFollows',
  'clubConnections', 'clubVerifications', 'eventReservations', 'bookings',
  'profileCards', 'profileExchanges', 'chat', 'meta', 'onlineUsers',
  'rateLimits', 'users',
  // api 라우터가 쓰는 나머지 — 이 이름이 빠져 있으면 「모르는 모음」으로
  // 던져서, 이메일 로그인(emailAuthCodes·loginTokens)까지 같이 죽습니다
  'analytics_events', 'drinkOrders', 'emailAuthCodes', 'loginTokens',
  'messages', 'songComments', 'userProfiles', 'guests_v2',
  // 적은 글이 남을 자리 — 모집 글 · 방명록 · 신고
  'clubRecruits', 'eventGuestbook', 'reports',
  // 그 공연에 서는 사람 — 운영진과 다릅니다 (보는 것만)
  'eventCrew',
  // 공연장이 비워 둔 날과 그 날에 들어온 동아리 지원 (venueDaysApi.js)
  'venueOpenDays', 'venueDayApplications',
  // 공연 당일 공지 (showNoticesApi.js)
  'showNotices',
  // 맞대고 흔들기 — 잠깐 쓰는 기록과, 공연에서 만난 사람 (shakeApi.js)
  'shakeSessions', 'showMeetings',
  /*
    12-13 에 찾은 빠진 모음. 이대로 바꾸면 그 길이 「모르는 모음」 으로
    던졌습니다 — 알림 켜기, 은행 입금 알림 전달, 문자 인증, 예매 자리 세기.
    bookingInfo · performanceData 는 옛 앱이 씁니다.
  */
  'pushTokens', 'depositHooks', 'phoneAuthCodes', 'eventSeatShards',
  'bookingInfo', 'performanceData',
]
const TABLES = new Set(SUPABASE_TABLES)

function table(name) {
  if (!TABLES.has(name)) throw new Error(`모르는 모음: ${name}`)
  return `"${name}"`
}

/** Date 를 ISO 글자로. 중첩된 것까지 내려갑니다 */
function toJson(value) {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(toJson)
  if (value && typeof value === 'object') {
    // 파이어스토어 Timestamp 가 섞여 들어올 수 있습니다
    if (typeof value.toDate === 'function') return value.toDate().toISOString()
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue // 파이어스토어도 undefined 는 안 적습니다
      out[k] = toJson(v)
    }
    return out
  }
  return value
}

/** 파이어스토어 스냅샷 모양 */
function snap(id, row) {
  const data = row ? row.data : null
  return {
    id,
    exists: !!row,
    data: () => (data ? { ...data } : undefined),
    get: (field) => (data ? data[field] : undefined),
  }
}

function queryResult(rows) {
  const docs = rows.map((r) => snap(r.id, r))
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (f) => docs.forEach(f) }
}

/* ─────────────────────── 거르기 ─────────────────────── */

/**
 * 칸 이름을 SQL 에 그대로 적습니다.
 *
 * 전에는 칸 이름도 값처럼 넘겼습니다(`data -> $1`). 그러면 포스트그레스가
 * 어느 칸을 보는지 미리 몰라 색인을 못 쓰고, 거를 때마다 표를 처음부터
 * 끝까지 읽었습니다. 칸 이름은 우리 코드에 적힌 것뿐이라 그대로 적고,
 * 영문 · 숫자 · 밑줄이 아니면 멈춥니다.
 */
function fieldSql(field) {
  if (typeof field !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(field)) {
    throw new Error(`칸 이름으로 못 쓰는 글자: ${field}`)
  }
  return `data -> '${field}'`
}

/**
 * where 를 SQL 로.
 *
 * `==` 와 `array-contains` 만 씁니다 (서른일곱 군데 중 서른다섯과 둘).
 * 다른 연산자가 들어오면 조용히 넘기지 않고 멈춥니다 — 조용히 넘기면
 * 거르지 않은 목록이 맞는 답인 척 돌아옵니다.
 *
 * 값은 jsonb 끼리 견줍니다. `->>` 로 글자만 보면 숫자 10 과 글자 "10"
 * 이 같아지고, 불리언과 null 도 뭉개집니다.
 */
function whereSql(filters, params) {
  const parts = []
  for (const [field, op, value] of filters) {
    const useOp = op === undefined ? '==' : op
    if (useOp === '==') {
      params.push(JSON.stringify(toJson(value) ?? null))
      parts.push(`${fieldSql(field)} = $${params.length}::jsonb`)
    } else if (useOp === 'array-contains') {
      params.push(JSON.stringify([toJson(value)]))
      parts.push(`${fieldSql(field)} @> $${params.length}::jsonb`)
    } else {
      throw new Error(`아직 못 다루는 연산자: ${useOp}`)
    }
  }
  return parts.length ? `where ${parts.join(' and ')}` : ''
}

function buildSelect(name, filters, opts) {
  const params = []
  const where = whereSql(filters, params)
  let sql = `select id, data from ${table(name)} ${where}`
  if (opts.order) {
    const [field, dir] = opts.order
    sql += ` order by ${fieldSql(field)} ${dir === 'desc' ? 'desc' : 'asc'}`
  }
  if (opts.limit != null) {
    params.push(opts.limit)
    sql += ` limit $${params.length}`
  }
  return { sql, params }
}

/* ─────────────────────── 쓰기 ─────────────────────── */

async function run(client, sql, params) {
  const c = client || (await getPool())
  return c.query(sql, params)
}

/** 문서 하나 지우기 */
function removeDoc(client, name, id) {
  return run(client, `delete from ${table(name)} where id = $1`, [id])
}

async function setDoc(client, name, id, data, options) {
  const merge = options && options.merge === true
  const json = JSON.stringify(toJson(data))
  if (merge) {
    // 파이어스토어의 merge 는 **얕은** 덮어쓰기입니다. || 가 바로 그겁니다
    await run(
      client,
      `insert into ${table(name)} (id, data) values ($1, $2::jsonb)
       on conflict (id) do update set data = ${table(name)}.data || excluded.data`,
      [id, json],
    )
  } else {
    await run(
      client,
      `insert into ${table(name)} (id, data) values ($1, $2::jsonb)
       on conflict (id) do update set data = excluded.data`,
      [id, json],
    )
  }
}

async function updateDoc(client, name, id, data) {
  const res = await run(
    client,
    `update ${table(name)} set data = data || $2::jsonb where id = $1 returning id`,
    [id, JSON.stringify(toJson(data))],
  )
  if (res.rowCount === 0) {
    // 파이어스토어 update 는 문서가 없으면 던집니다. 그 차이에 기대는
    // 자리가 있을 수 있으니 똑같이 던집니다
    const e = new Error(`NOT_FOUND: ${name}/${id}`)
    e.code = 5
    throw e
  }
}

/* ─────────────────────── 참조 ─────────────────────── */

function docRef(name, id, client) {
  return {
    id,
    _collection: name,
    _id: id,
    path: `${name}/${id}`,
    async get() {
      const res = await run(client, `select id, data from ${table(name)} where id = $1`, [id])
      return snap(id, res.rows[0] || null)
    },
    set: (data, options) => setDoc(client, name, id, data, options),
    update: (data) => updateDoc(client, name, id, data),
    delete: () => run(client, `delete from ${table(name)} where id = $1`, [id]),
  }
}

function query(name, filters, opts, client) {
  return {
    where: (f, op, v) => query(name, [...filters, [f, op, v]], opts, client),
    limit: (n) => query(name, filters, { ...opts, limit: n }, client),
    orderBy: (f, dir) => query(name, filters, { ...opts, order: [f, dir] }, client),
    async get() {
      const { sql, params } = buildSelect(name, filters, opts)
      const res = await run(client, sql, params)
      return queryResult(res.rows)
    },
  }
}

function randomDocId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

function collection(name, client) {
  return {
    doc: (id) => docRef(name, id === undefined ? randomDocId() : id, client),
    where: (f, op, v) => query(name, [[f, op, v]], {}, client),
    limit: (n) => query(name, [], { limit: n }, client),
    orderBy: (f, dir) => query(name, [], { order: [f, dir] }, client),
    get: () => query(name, [], {}, client).get(),
    async add(data) {
      const id = randomDocId()
      await setDoc(client, name, id, data)
      return docRef(name, id, client)
    },
  }
}

/* ─────────────────────── 트랜잭션 ─────────────────────── */

async function runOnce(fn) {
  const p = await getPool()
  const client = await p.connect()
  try {
    await client.query('begin')
    const tx = {
      async get(ref) {
        if (!ref || ref._collection === undefined) {
          throw new Error('트랜잭션 안에서는 문서 하나씩만 읽습니다')
        }
        table(ref._collection)
        await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
          `${ref._collection}/${ref._id}`,
        ])
        return docRef(ref._collection, ref._id, client).get()
      },
      set: (ref, data, options) => setDoc(client, ref._collection, ref._id, data, options),
      update: (ref, data) => updateDoc(client, ref._collection, ref._id, data),
      delete: (ref) => removeDoc(client, ref._collection, ref._id),
    }
    const result = await fn(tx)
    await client.query('commit')
    return result
  } catch (e) {
    await client.query('rollback').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}

/* ─────────────────────── 바깥에 내보내는 것 ─────────────────────── */

export function getSupabaseDb() {
  return {
    collection: (name) => collection(name, null),

    async getAll(...refs) {
      const out = []
      for (const r of refs) out.push(await r.get())
      return out
    },

    /**
     * 트랜잭션. 파이어스토어는 읽기를 먼저 다 하고 쓰기를 뒤에 몰아
     * 하지만, 포스트그레스는 그럴 필요가 없습니다. 같은 연결 안에서
     * 그냥 순서대로 합니다.
     *
     * **트랜잭션 안에서 읽은 문서는 잠급니다.** 전에는 그냥 읽어서, 남은
     * 한 자리에 둘이 같이 들어오면 둘 다 「한 자리 남음」 을 읽고 둘 다
     * 예매됐습니다. 파이어스토어는 이걸 막아 주는데 여기서는 안 막혔습니다.
     *
     * 행 잠금(`for update`)이 아니라 문서 이름으로 잠급니다
     * (`pg_advisory_xact_lock`). 아직 없는 문서도 잠가야 하기 때문입니다 —
     * 예매 자리 칸이나 새 예매처럼, 둘이 동시에 「없음」 을 읽고 둘 다
     * 만들면 하나가 사라집니다. 잠금은 트랜잭션이 끝나면 풀립니다.
     *
     * 둘이 서로의 잠금을 기다리면(교착) 포스트그레스가 한쪽을 멈춥니다.
     * 파이어스토어처럼 처음부터 다시 돌립니다 — 다섯 번까지.
     */
    async runTransaction(fn) {
      for (let attempt = 1; ; attempt++) {
        try {
          return await runOnce(fn)
        } catch (e) {
          const retry = e && (e.code === '40P01' || e.code === '40001')
          if (!retry || attempt >= 5) throw e
          await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30))
        }
      }
    },

    /** 묶음 쓰기. 한 트랜잭션으로 보냅니다 */
    batch() {
      const ops = []
      return {
        set: (ref, data, options) => ops.push(['set', ref, data, options]),
        update: (ref, data) => ops.push(['update', ref, data]),
        delete: (ref) => ops.push(['delete', ref]),
        async commit() {
          const p = await getPool()
          const client = await p.connect()
          try {
            await client.query('begin')
            for (const [kind, ref, data, options] of ops) {
              if (kind === 'set') await setDoc(client, ref._collection, ref._id, data, options)
              else if (kind === 'update') await updateDoc(client, ref._collection, ref._id, data)
              else {
                await run(client, `delete from ${table(ref._collection)} where id = $1`, [ref._id])
              }
            }
            await client.query('commit')
          } catch (e) {
            await client.query('rollback').catch(() => {})
            throw e
          } finally {
            client.release()
          }
        },
      }
    },
  }
}
