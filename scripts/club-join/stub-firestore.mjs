/**
 * 가입 흐름 시험용 — 메모리 안 Firestore 흉내 + 모듈 바꿔 끼우기.
 *
 * 이 파일 하나가 둘을 합니다.
 *   1. `getAdminDb()` 를 내줍니다 — 메모리 Map 하나가 데이터베이스입니다
 *   2. Node 의 resolve 훅으로 `firebaseAdmin.js` 를 이 파일로 바꿔 끼웁니다
 *
 * 그래서 **실제 키도 실제 데이터도 쓰지 않습니다.** 시험이 운영 데이터를
 * 건드리면 시험을 돌리기가 무서워지고, 무서운 시험은 안 돌립니다.
 *
 * 흉내는 쓰는 만큼만 있습니다 — doc.get/set/update/delete 와
 * where(...).get(), db.getAll. 더 쓰게 되면 여기에 더합니다.
 */

const store = new Map() // "컬렉션/문서" → 값

function docRef(col, id) {
  const key = `${col}/${id}`
  return {
    id,
    async get() {
      const data = store.get(key)
      return { exists: store.has(key), id, data: () => (data ? { ...data } : undefined) }
    },
    /**
     * `{ merge: true }` 를 무시하고 문서를 통째로 갈아엎고 있었습니다.
     * 진짜 Firestore 는 적은 칸만 바꿉니다. 그래서 한 칸만 고치는
     * 코드가 시험에서는 나머지 칸을 다 날렸고, 다음 줄에서 「남의
     * 것」 이라며 403 이 났습니다 — 코드가 아니라 흉내가 틀렸습니다.
     */
    async set(data, options) {
      const merge = options && options.merge === true
      store.set(key, merge && store.has(key) ? { ...store.get(key), ...data } : { ...data })
    },
    async update(patch) {
      if (!store.has(key)) throw new Error('not_found')
      store.set(key, { ...store.get(key), ...patch })
    },
    async delete() {
      store.delete(key)
    },
  }
}

function query(col, filters, opts = {}) {
  return {
    where(field, op, value) {
      return query(col, [...filters, [field, value, op]], opts)
    },
    limit(n) {
      return query(col, filters, { ...opts, limit: n })
    },
    orderBy(field, dir) {
      return query(col, filters, { ...opts, order: [field, dir === 'desc' ? -1 : 1] })
    },
    async get() {
      let docs = []
      for (const [key, data] of store) {
        if (!key.startsWith(`${col}/`)) continue
        const hit = ([f, v, op]) =>
          op === 'array-contains' ? Array.isArray(data[f]) && data[f].includes(v)
          : op === 'in' ? Array.isArray(v) && v.includes(data[f])
          : op === '>=' ? data[f] != null && data[f] >= v
          : data[f] === v
        if (filters.every(hit)) {
          docs.push({ id: key.slice(col.length + 1), data: () => ({ ...data }) })
        }
      }
      if (opts.order) {
        const [f, dir] = opts.order
        docs.sort((a, b) => ((a.data()[f] ?? 0) > (b.data()[f] ?? 0) ? dir : -dir))
      }
      if (opts.limit != null) docs = docs.slice(0, opts.limit)
      return { docs, empty: docs.length === 0, size: docs.length }
    },
  }
}

/** 트랜잭션을 한 줄로 세우는 자리 */
let txChain = Promise.resolve()

export function getAdminDb() {
  return {
    collection(col) {
      return {
        doc: (id) => docRef(col, id),
        where: (f, o, v) => query(col, []).where(f, o, v),
        limit: (n) => query(col, []).limit(n),
        orderBy: (f, d) => query(col, []).orderBy(f, d),
        get: () => query(col, []).get(),
      }
    },
    /**
     * 문서 여러 개를 한 번에 읽습니다.
     *
     * 없어서 **예매 조회가 통째로 503 이었습니다** — 예매 목록은 공연
     * 제목과 일시를 지금 공연 문서에서 다시 읽는데(`withCurrentEventInfo`)
     * 그게 이 함수를 씁니다. 「교류 동아리 목록」 을 내주는 자리
     * (`clubsApi` get)도 같은 함수를 쓰고, 그래서 교류를 맺은 동아리의
     * 페이지가 「아직 밴디에 없는 동아리예요」 로 떴습니다. 시험은
     * 돌려받은 값이 `undefined` 라 그냥 지나갔습니다 — 흉내에 없는 길은
     * 시험이 통과해도 본 적이 없는 길입니다.
     *
     * 순서는 넘긴 순서를 그대로 지킵니다.
     */
    async getAll(...refs) {
      return Promise.all(refs.map((ref) => ref.get()))
    },

    /**
     * 속도 제한이 트랜잭션으로 셉니다. 여기선 한 줄로 도니까 그냥
     * 읽고 쓰면 됩니다 — 겹칠 일이 없습니다.
     */
    async runTransaction(fn) {
      /*
        한 번에 하나씩 돕니다. 진짜 데이터베이스도 같은 문서를 건드리는
        트랜잭션은 차례로 돌립니다. 한꺼번에 여러 예매를 넣는 시험에서 둘이
        같은 수를 읽고 둘 다 써 버리면, 없는 버그를 보게 됩니다.
      */
      const run = txChain.then(() =>
        fn({
          get: (ref) => ref.get(),
          // options 를 버리고 있었습니다 — 트랜잭션 안의 merge 도 똑같이 날렸습니다
          set: (ref, data, options) => ref.set(data, options),
          update: (ref, patch) => ref.update(patch),
          delete: (ref) => ref.delete(),
        }),
      )
      txChain = run.catch(() => {})
      return run
    },
  }
}

/**
 * 파일 통 흉내.
 *
 * 올린 파일을 메모리에 들고만 있습니다. 시험에서 보려는 건 누가 올릴
 * 수 있는가이지, 바이트가 어디에 떨어지는가가 아닙니다.
 */
const files = new Map()

export function getAdminBucket() {
  return {
    name: 'test-bucket.firebasestorage.app',
    file(name) {
      return {
        async save(bytes, opts) {
          files.set(name, { bytes, opts })
        },
        async delete() {
          files.delete(name)
        },
      }
    },
  }
}

/** 시험에서는 보내는 자리를 바꿔 끼우므로 파이어베이스는 켜진 것으로 칩니다 */
export function ensureFirebaseApp() {
  return true
}

export function mapFirestoreError(e) {
  return String(e)
}

/** Node 가 `firebaseAdmin.js` 를 찾을 때 이 파일을 내줍니다 */
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('firebaseAdmin.js')) {
    return next(import.meta.url, context)
  }
  return next(specifier, context)
}
