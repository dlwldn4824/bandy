import { useEffect, useState } from 'react'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import { useAdminGate, getAdminToken } from '../auth/adminGate.ts'
import { callJoins } from '../auth/bandyApi.ts'
import { AdminLock } from './S32Admin.tsx'
import './S32Admin.css'

type Signup = { nickname: string; realName: string; school: string; onboarded: boolean; createdAt: number }

const WEEK = 7 * 86400000
const day = (ms: number) =>
  ms ? new Date(ms).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : ''

/** 밴디 가입자 수 · 최근 가입자 — 운영자 코드로만 엽니다 */
const S32bSignups = () => {
  const { ok: unlocked, verifyAdminCode } = useAdminGate()
  const [data, setData] = useState<{ total: number; users: Signup[] } | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!unlocked) return
    callJoins<{ total: number; users: Signup[] }>('admin-users', {}, { token: getAdminToken() })
      .then((d) => setData({ total: d.total ?? 0, users: d.users ?? [] }))
      .catch(() => setErr('불러오지 못했습니다.'))
  }, [unlocked])

  if (!unlocked) return <AdminLock verify={verifyAdminCode} />
  const since = Date.now() - WEEK
  const week = data ? data.users.filter((u) => u.createdAt >= since).length : 0

  return (
    <Phone>
      <TopBar title="밴디 가입자" back={false} />
      <div className="lui-body">
        <div className="s32">
          {err && <p className="s32__err">{err}</p>}
          {!data && !err && <p className="s32__load">불러오는 중…</p>}
          {data && (
            <>
              <div className="lui-card s32__group" style={{ padding: 16 }}>
                <p style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>{data.total}명</p>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--lui-sub)' }}>
                  전체 가입자 · 최근 7일 {week}명
                </p>
              </div>
              <div className="s32__gap" />
              <SectionHeader title="최근 가입자" aside={`${data.users.length}명까지`} />
              <div className="lui-card s32__group">
                {data.users.map((u, i) => (
                  <div key={i} className="lui-menu__item">
                    <span className="lui-menu__label">
                      {u.nickname || '닉네임 없음'}
                      {u.realName && u.realName !== u.nickname ? ` (${u.realName})` : ''}
                    </span>
                    <span className="lui-menu__sub">
                      {[day(u.createdAt), u.school, u.onboarded ? '' : '가입 정보 미완료'].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Phone>
  )
}

export default S32bSignups
