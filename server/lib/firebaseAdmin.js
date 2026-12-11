import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

let cachedDb = null
let cachedBucket = null

/**
 * 포스터를 둘 곳.
 *
 * 버킷 이름은 클라이언트 설정에도 들어 있는 공개 값이지만, 서버가 그걸
 * 읽을 길이 없어 환경 변수로 받습니다. 없으면 서비스 계정의 project_id
 * 로 지어 봅니다 — 요즘 만든 프로젝트는 `<id>.firebasestorage.app` 입니다.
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
export function getAdminDb() {
  if (cachedDb) return cachedDb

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

  cachedDb = getFirestore()
  return cachedDb
}

/**
 * 파일을 두는 통. 포스터가 첫 손님입니다.
 *
 * 올리는 건 **서버를 거칩니다.** 브라우저에서 바로 올리려면 Firebase 로
 * 로그인돼 있어야 하는데, 밴디는 그 길을 안 씁니다 — 저희 토큰으로
 * 신원을 봅니다. 저장소 규칙을 열어 두고 브라우저에서 바로 올리게 하면,
 * 누구나 아무 파일이나 쌓을 수 있습니다.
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
