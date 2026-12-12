import { useEffect, useState } from 'react'
import Button from '../components/Button.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import './DepositHook.css'

interface Hook {
  active: boolean
  createdAt: number | null
  lastAt: number | null
  lastResult: string
}

/** 마지막으로 받은 알림이 어떻게 됐는지 — 서버의 `result` 그대로를 사람 말로 */
const RESULT: Record<string, string> = {
  confirmed: '예매를 확인했습니다',
  no_match: '맞는 예매가 없었습니다',
  not_deposit: '입금 알림이 아니었습니다',
  ambiguous: '이름과 금액이 같은 예매가 여럿이라 확인하지 않았습니다',
  amount_differs: '금액이 달라 확인하지 않았습니다',
  duplicate: '이미 받은 알림이었습니다',
}

const when = (ms: number | null) => {
  if (!ms) return ''
  const t = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${t.getMonth() + 1}.${t.getDate()} ${two(t.getHours())}:${two(t.getMinutes())}`
}

function messageFor(e: unknown): string {
  if (e instanceof NoServerError) return '서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.'
  if (e instanceof JoinApiError && e.code === 'not_a_manager') return '운영진만 할 수 있어요.'
  return '하지 못했어요. 잠시 뒤 다시 해 주세요.'
}

/**
 * 은행 입금 알림을 밴디로 넘겨주는 주소 — 만들기 · 다시 만들기 · 끄기.
 *
 * 통장 주인의 폰에 오는 은행 입금 알림을 알림 전달 앱이 이 주소로 보내면,
 * 서버가 예매자 이름과 금액을 찾아 확인합니다 (`server/lib/depositNotes.js`).
 *
 * **주소는 만든 그때만 보입니다.** 서버는 열쇠를 해시로만 들고 있어서 다시
 * 보여 줄 수 없습니다. 잃어버리면 다시 만듭니다 — 그러면 옛 주소는 죽습니다.
 */
const DepositHook = ({ clubId }: { clubId: string }) => {
  const [hook, setHook] = useState<Hook | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState<'yes' | 'blocked' | null>(null)

  useEffect(() => {
    let alive = true
    setHook(null)
    setUrl('')
    setError('')
    callEvents<{ hook?: Hook }>('club-deposit-hook', { clubId })
      .then((data) => {
        if (alive && data.hook) setHook(data.hook)
      })
      .catch(() => {
        /* 못 읽으면 이 칸을 그리지 않습니다 — 계좌 등록은 그대로 됩니다 */
      })
    return () => {
      alive = false
    }
  }, [clubId])

  const act = async (op: 'create' | 'revoke') => {
    if (busy) return
    setBusy(true)
    setError('')
    setCopied(null)
    try {
      const data = await callEvents<{ hook?: Hook; key?: string }>('club-deposit-hook', { clubId, op })
      if (data.hook) setHook(data.hook)
      setUrl(data.key ? `${window.location.origin}/api/deposit-note?k=${data.key}` : '')
    } catch (e) {
      setError(messageFor(e))
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('yes')
    } catch {
      // 앱 안 브라우저에서 막히는 때가 있습니다. 글자를 길게 눌러 복사할 수 있습니다
      setCopied('blocked')
    }
  }

  if (!hook) return null

  return (
    <div className="dh">
      <SectionHeader title="입금 알림으로 자동 확인" aside={hook.active ? '켜짐' : '꺼짐'} />
      <p className="dh__lead">
        은행 앱의 입금 알림을 밴디로 전달하시면, 예매자 이름과 금액이 같은 입금은 자동으로
        확인됩니다. 이 통장의 입금 알림을 받는 안드로이드 폰에 알림 전달 앱을 설치하고, 아래에서
        만든 주소를 넣으시면 됩니다.
      </p>

      {url && (
        <div className="lui-card dh__url">
          <p className="dh__url-text">{url}</p>
          <Button size="sm" variant="ghost" onClick={() => void copy()}>
            {copied === 'yes' ? '복사했어요' : '주소 복사'}
          </Button>
          {copied === 'blocked' && (
            <p className="dh__note">복사가 막혔습니다. 주소를 길게 눌러 복사해 주세요.</p>
          )}
          <p className="dh__note">
            이 주소는 지금만 보입니다. 주소를 아는 사람은 입금 알림을 보낼 수 있으니, 전달 앱에
            넣은 뒤에는 다른 곳에 남기지 마세요.
          </p>
        </div>
      )}

      {hook.active && (
        <p className="dh__state">
          {hook.lastAt
            ? `마지막으로 받은 알림: ${when(hook.lastAt)} · ${RESULT[hook.lastResult] ?? '받았습니다'}`
            : '아직 받은 알림이 없습니다.'}
        </p>
      )}
      {error && <p className="dh__error">{error}</p>}

      <div className="dh__actions">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act('create')}>
          {busy ? '하는 중' : hook.active ? '주소 다시 만들기' : '전달 주소 만들기'}
        </Button>
        {hook.active && (
          <button type="button" className="dh__off" disabled={busy} onClick={() => void act('revoke')}>
            끄기
          </button>
        )}
      </div>
      {hook.active && !url && (
        <p className="dh__note">다시 만들면 전에 쓰던 주소는 더 듣지 않습니다.</p>
      )}
    </div>
  )
}

export default DepositHook
