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
 * where(...).get(). 더 쓰게 되면 여기에 더합니다.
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
    async set(data) {
      store.set(key, { ...data })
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
    where(field, _op, value) {
      return query(col, [...filters, [field, value]], opts)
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
        if (filters.every(([f, v]) => data[f] === v)) {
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
     * 속도 제한이 트랜잭션으로 셉니다. 여기선 한 줄로 도니까 그냥
     * 읽고 쓰면 됩니다 — 겹칠 일이 없습니다.
     */
    async runTransaction(fn) {
      return fn({
        get: (ref) => ref.get(),
        set: (ref, data) => ref.set(data),
        update: (ref, patch) => ref.update(patch),
        delete: (ref) => ref.delete(),
      })
    },
  }
}

/**
 * 파일 통 흉내.
 *
 * 올린 파일을 메모리에 들고만 있습니다. 시험에서 보려는 건 **누가 올릴
 * 수 있는가**이지, 바이트가 어디에 떨어지는가가 아닙니다.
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
