import { useEffect, useState } from 'react'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import { useAdminGate, getAdminToken, type AdminGateResult } from '../auth/adminGate.ts'
import { callJoins } from '../auth/bandyApi.ts'
import './S32Admin.css'

/**
 * S32 밴디 운영자 — 학교 인증을 들여다보는 자리.
 *
 * 전에는 **동아리 생성을 승인하는** 화면이었습니다. 등록이 기다림 없이
 * 끝나게 되면서 승인할 것이 없어졌습니다.
 *
 * 그래도 사람이 봐야 하는 게 남습니다 — **어긋난 것**입니다. 「광운대학교」
 * 로 적어 놓고 다른 학교 메일로 인증했다면, 이름을 선점한 것이거나 적은
 * 학교가 틀린 것이고 둘 다 코드로는 못 가립니다.
 *
 * **앱 안에 있을 필요가 없는 화면입니다.** 운영자는 몇 명이라 탭에도
 * 메뉴에도 두지 않았습니다. 주소를 아는 것은 비밀이 아니므로 자물쇠는
 * 서버가 채웁니다(`auth/adminGate.ts`).
 */

interface VerifyRow {
  clubId: string
  clubName: string
  university: string
  domain: string
  state: 'done' | 'pending'
  verifiedAt: string | null
}
interface PlainRow {
  clubId: string
  clubName: string
  university: string
}

const S32Admin = () => {
  const { ok: unlocked, verifyAdminCode } = useAdminGate()
  const [rows, setRows] = useState<VerifyRow[] | null>(null)
  const [plain, setPlain] = useState<PlainRow[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!unlocked) return
    let alive = true
    void (async () => {
      try {
        const data = await callJoins<{ verifications: VerifyRow[]; unverified: PlainRow[] }>(
          'admin-verifications',
          {},
          { token: getAdminToken() },
        )
        if (!alive) return
        setRows(data.verifications ?? [])
        setPlain(data.unverified ?? [])
      } catch {
        if (alive) setErr('불러오지 못했습니다.')
      }
    })()
    return () => {
      alive = false
    }
  }, [unlocked])

  if (!unlocked) return <AdminLock verify={verifyAdminCode} />

  const done = (rows ?? []).filter((r) => r.state === 'done')
  /**
   * 적어 놓은 학교와 인증한 도메인이 어긋난 줄.
   *
   * 도메인에서 학교 이름을 맞춰 보는 표는 두지 않았습니다 — 171곳을
   * 지어내면 틀린 줄이 섞입니다. 사람이 보고 판단합니다.
   */
  const odd = done.filter((r) => r.university && r.domain)

  return (
    <Phone>
      <TopBar title="학교 인증" back={false} />
      <div className="lui-body">
        <div className="s32">
          {err && <p className="s32__err">{err}</p>}
          {rows === null && !err && <p className="s32__load">불러오는 중…</p>}

          {rows !== null && (
            <>
              <SectionHeader title="인증된 동아리" aside={String(done.length)} />
              <div className="lui-card s32__group">
                {done.length === 0 && <p className="s32__none">아직 없습니다.</p>}
                {odd.map((r) => (
                  <div key={r.clubId} className="s32-row">
                    <span className="s32-row__club">{r.clubName}</span>
                    <span className="s32-row__sub">
                      적어 둔 학교 {r.university} · 인증 {r.domain}
                    </span>
                    {r.verifiedAt && (
                      <span className="s32-row__at">
                        {new Date(r.verifiedAt).toLocaleDateString('ko-KR')}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="s32__gap" />
              <SectionHeader title="딱지 없는 동아리" aside={String(plain.length)} />
              <div className="lui-card s32__group">
                {plain.length === 0 && <p className="s32__none">없습니다.</p>}
                {plain.map((r) => (
                  <div key={r.clubId} className="s32-row">
                    <span className="s32-row__club">{r.clubName}</span>
                    <span className="s32-row__sub">{r.university || '학교 없음'}</span>
                  </div>
                ))}
              </div>

              <div className="s32__gap" />
              <p className="s32__note">
                학교가 없는 밴드는 인증할 길이 없습니다. 딱지가 없다고 막지 않으니, 여기 있는
                것만으로는 문제가 아닙니다.
              </p>
            </>
          )}
        </div>
      </div>
    </Phone>
  )
}

const LOCK_SAYS: Record<Exclude<AdminGateResult, 'ok'>, string> = {
  wrong: '코드가 다릅니다.',
  too_many: '여러 번 틀렸습니다. 잠시 뒤에 다시 해 주세요.',
  not_configured: '서버에 운영자 코드(ADMIN_LOGIN_CODE)가 아직 없습니다.',
  unreachable: '서버에 닿지 못했습니다. 잠시 뒤에 다시 해 주세요.',
}

const AdminLock = ({ verify }: { verify: (code: string) => Promise<AdminGateResult> }) => {
  const [code, setCode] = useState('')
  const [says, setSays] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const submit = async () => {
    if (!code.trim() || asking) return
    setAsking(true)
    setSays(null)
    const r = await verify(code)
    setAsking(false)
    if (r === 'ok') return
    setCode('')
    setSays(LOCK_SAYS[r])
  }

  return (
    <Phone>
      <TopBar title="학교 인증" back={false} />
      <div className="lui-body">
        <div className="s32-lock">
          <div className="lui-card s32-lock__card">
            <p className="s32-lock__title">운영자 코드를 넣어 주세요</p>
            <p className="s32-lock__sub">밴디 운영자만 엽니다.</p>
            <input
              className="lui-input s32-lock__input"
              type="password"
              value={code}
              autoComplete="off"
              placeholder="운영자 코드"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submit()
              }}
            />
            {says && <p className="s32-lock__says">{says}</p>}
          </div>
        </div>
      </div>
      <div className="lui-bottombar lui-bottombar--stack">
        <Button block disabled={!code.trim() || asking} onClick={() => void submit()}>
          {asking ? '확인하는 중…' : '열기'}
        </Button>
      </div>
    </Phone>
  )
}

export default S32Admin
