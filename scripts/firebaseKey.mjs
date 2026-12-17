/*
  내 컴퓨터 명령(npm run signups · dashboard)이 파이어베이스에 붙을 키를 찾습니다.
  .env.local 의 FIREBASE_SERVICE_ACCOUNT → 인자로 준 키 파일 → 프로젝트 폴더의
  *firebase-adminsdk*.json (깃에 안 올라갑니다) 순서입니다.
*/
import { readFileSync, readdirSync } from 'node:fs'
import process from 'node:process'

export async function openDb() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    const file = process.argv[2] || readdirSync('.').find((f) => /firebase-adminsdk.*\.json$/.test(f))
    try {
      if (file) process.env.FIREBASE_SERVICE_ACCOUNT = readFileSync(file, 'utf8')
    } catch {
      console.error(`키 파일을 찾지 못했습니다: ${file}`)
      console.error('경로를 확인하거나, 키 파일을 bandy 폴더에 두고 다시 실행해 주세요.')
      process.exit(1)
    }
  }
  const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
  try {
    return getAdminDb()
  } catch (e) {
    console.error('파이어베이스에 접속하지 못했습니다. 파이어베이스 콘솔 → 프로젝트 설정 → 서비스 계정 →')
    console.error('「새 비공개 키 생성」 으로 받은 JSON 파일을 이 프로젝트 폴더에 넣고 다시 실행해 주세요.')
    console.error(String(e?.message || e))
    process.exit(1)
  }
}
