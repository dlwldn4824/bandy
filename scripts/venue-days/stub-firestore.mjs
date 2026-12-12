/**
 * 공연장 빈 날 시험용 — 메모리 안 Firestore 흉내.
 *
 * `scripts/club-join/stub-firestore.mjs` 와 하는 일이 같은데 **비교 연산자를
 * 봅니다.** 그쪽 흉내는 `where(f, op, v)` 의 op 를 버리고 늘 `===` 로
 * 맞춰서, 빈 날 목록이 쓰는 `where('at', '>=', 지금)` 과 지원 수를 세는
 * `where('dayId', 'in', [...])` 이 아무것도 못 찾습니다. 그 파일을 고치면
 * 가입 시험까지 같이 흔들리니 여기에 따로 둡니다.
 *
 * 흉내는 쓰는 만큼만 있습니다 — doc.get/set/update/delete 와
 * where(...).orderBy(...).limit(...).get().
 */

const store = new Map() // "컬렉션/문서" → 값

export function resetStore() {
  store.clear()
}

function docRef(col, id) {
  const key = `${col}/${id}`
  return {
    id,
    async get() {
      const data = store.get(key)
      return { exists: store.has(key), id, data: () => (data ? { ...data } : undefined) }
    },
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

/** 날짜든 숫자든 한 줄에 놓고 견줍니다 */
function cmpValue(v) {
  if (v instanceof Date) return v.getTime()
  if (v && typeof v.toMillis === 'function') return v.toMillis()
  return v
}

function matches(data, [field, op, value]) {
  const left = cmpValue(data[field])
  const right = cmpValue(value)
  switch (op) {
    case '==':
      return left === right
    case '!=':
      return left !== right
    case '>':
      return left > right
    case '>=':
      return left >= right
    case '<':
      return left < right
    case '<=':
      return left <= right
    case 'in':
      return Array.isArray(value) && value.map(cmpValue).includes(left)
    case 'array-contains':
      return Array.isArray(data[field]) && data[field].includes(value)
    default:
      throw new Error(`stub-firestore: 모르는 연산자 ${op}`)
  }
}

function query(col, filters, opts = {}) {
  return {
    where(field, op, value) {
      return query(col, [...filters, [field, op, value]], opts)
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
        if (filters.every((f) => matches(data, f))) {
          const id = key.slice(col.length + 1)
          docs.push({ id, data: () => ({ ...data }), ref: docRef(col, id) })
        }
      }
      if (opts.order) {
        const [f, dir] = opts.order
        docs.sort((a, b) => {
          const av = cmpValue(a.data()[f]) ?? 0
          const bv = cmpValue(b.data()[f]) ?? 0
          return av > bv ? dir : av < bv ? -dir : 0
        })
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
    async getAll(...refs) {
      return Promise.all(refs.map((ref) => ref.get()))
    },
    async runTransaction(fn) {
      return fn({
        get: (ref) => ref.get(),
        set: (ref, data, options) => ref.set(data, options),
        update: (ref, patch) => ref.update(patch),
        delete: (ref) => ref.delete(),
      })
    },
  }
}

export function getAdminBucket() {
  return {
    name: 'test-bucket.firebasestorage.app',
    file() {
      return { async save() {}, async delete() {} }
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
