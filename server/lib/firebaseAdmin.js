import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { getSupabaseDb } from './supabaseDb.js'

let cachedDb = null
let cachedBucket = null

/**
 * 포스터를 둘 곳.
 *
 * 버킷 이름은 클라이언트 설정에도 들어 있는 공개 값이지만, 서버가 그걸
 * 읽을 길이 없어 환경 변수로 받습니다. 없으면 서비스 계정의 project_id
 * 로 지어 봅니다. 요즘 만든 프로젝트는 `<id>.firebasestorage.app` 입니다.
 */
function bucketName(serviceAccount) {
  const given = process.env.FIREBASE_STORAGE_BUCKET
  if (given) return given.trim()
  const id = serviceAccount?.project_id
  return id ? `${id}.firebasestorage.app` : ''
}

/**
 * FIREBASE_SERVICE_ACCOUNT 환경 변수(서비스 계정 키 JSON 문자열 또는 base64)를
 * 사용해 firebase-admin을 초기화하고 Firestore 인스턴스를 반환합니다.
 */
/** 파이어베이스 앱을 켭니다. 서비스 계정이 없으면 던집니다 (`not_configured`) */
function initFirebaseApp() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
    if (!raw) {
      const error = new Error('FIREBASE_SERVICE_ACCOUNT is not configured')
      error.code = 'not_configured'
      throw error
    }

    let jsonText = raw.trim()
    if (!jsonText.startsWith('{')) {
      // base64로 저장된 경우 지원
      jsonText = Buffer.from(jsonText, 'base64').toString('utf8')
    }

    const serviceAccount = JSON.parse(jsonText)
    if (typeof serviceAccount.private_key === 'string' && serviceAccount.private_key.includes('\\n')) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n')
    }

    initializeApp({ credential: cert(serviceAccount), storageBucket: bucketName(serviceAccount) })
  }
}

/**
 * 폰 알림처럼 데이터베이스와 상관없이 파이어베이스가 필요한 곳에서 부릅니다.
 * 켜졌으면 true, 서비스 계정이 없으면 false — 던지지 않습니다.
 *
 * 데이터베이스를 슈퍼베이스로 바꾸면 `getAdminDb` 는 파이어베이스를 안 켭니다.
 * 그래서 알림 쪽이 따로 켤 수 있어야 합니다.
 */
export function ensureFirebaseApp() {
  try {
    initFirebaseApp()
    return getApps().length > 0
  } catch {
    return false
  }
}

/**
 * 어느 데이터베이스를 쓸지.
 *
 * `DB_BACKEND=supabase` 면 슈퍼베이스로 갑니다. 안 적으면 지금까지처럼
 * 파이어스토어입니다.
 *
 * 스위치를 여기 둔 까닭은, 서버 스물세 파일이 전부 이 함수 하나를
 * 부르기 때문입니다. 여기서 갈아끼우면 부르는 자리는 한 줄도 안
 * 바뀌고, 뭔가 틀어지면 환경 변수 하나로 되돌아옵니다.
 */
export function getAdminDb() {
  if (cachedDb) return cachedDb

  if (process.env.DB_BACKEND === 'supabase') {
    cachedDb = getSupabaseDb()
    return cachedDb
  }

  initFirebaseApp()
  cachedDb = getFirestore()
  return cachedDb
}

/**
 * 파일을 두는 통. 지금은 포스터만 들어 있습니다.
 *
 * 올리는 건 서버를 거칩니다. 브라우저에서 바로 올리려면 Firebase 로
 * 로그인돼 있어야 하는데, 밴디는 그 길을 안 쓰고 저희 토큰으로 신원을
 * 봅니다. 저장소 규칙을 열어 두고 브라우저에서 바로 올리게 하면 누구나
 * 아무 파일이나 쌓을 수 있습니다.
 */
export function getAdminBucket() {
  if (cachedBucket) return cachedBucket
  getAdminDb() // 초기화가 여기서 일어납니다
  cachedBucket = getStorage().bucket()
  if (!cachedBucket?.name) {
    const error = new Error('storage bucket is not configured')
    error.code = 'not_configured'
    throw error
  }
  return cachedBucket
}

export function mapFirestoreError(error) {
  if (error?.code === 'not_configured') return 'server_not_configured'
  const message = String(error?.message || error?.details || '')
  if (error?.code === 8 || message.includes('Quota exceeded') || message.includes('RESOURCE_EXHAUSTED')) {
    return 'firestore_quota_exceeded'
  }
  return 'internal_error'
}
