import { useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { hasAuthToken, JoinApiError, NoServerError, sendContact } from '../auth/bandyApi.ts'
import { getSession } from '../auth/kakao.ts'
import './ContactSheet.css'

const KINDS = [
  { id: 'bug', label: '오류 신고' },
  { id: 'question', label: '문의' },
  { id: 'other', label: '기타' },
] as const

/**
 * 마이 → 「오류 · 문의하기」.
 *
 * 보내면 밴디 메일로 갑니다. 운영자 전화번호를 화면에 적지 않으려고
 * 만든 자리입니다. 답장은 적어 준 메일로 갑니다.
 */
export default function ContactSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('bug')
  const [message, setMessage] = useState('')
  const [replyTo, setReplyTo] = useState(() => getSession()?.email ?? '')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const [error, setError] = useState('')
  const signedIn = hasAuthToken()
  const emailOk = !replyTo.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo.trim())
  const ready = message.trim().length >= 5 && emailOk && (signedIn || replyTo.trim().length > 0)

  const close = () => {
    onClose()
    if (state === 'sent') {
      setMessage('')
      setState('idle')
    }
  }

  const send = async () => {
    if (!ready || state === 'sending') return
    setState('sending')
    setError('')
    try {
      await sendContact({
        kind,
        message: message.trim(),
        replyTo: replyTo.trim() || undefined,
        page: window.location.pathname,
      })
      setState('sent')
    } catch (e) {
      setState('failed')
      const code = e instanceof JoinApiError ? e.code : ''
      setError(
        e instanceof NoServerError
          ? '지금은 보낼 수 없습니다. 잠시 뒤 다시 보내 주세요.'
          : code === 'rate_limited'
            ? '한 시간에 다섯 번까지 보낼 수 있습니다. 잠시 뒤 다시 보내 주세요.'
            : code === 'invalid_email'
              ? '답장 받을 메일 주소를 다시 확인해 주세요.'
              : '보내지 못했습니다. 잠시 뒤 다시 보내 주세요.',
      )
    }
  }

  return (
    <Sheet open={open} title="오류 · 문의하기" onClose={close}>
      {state === 'sent' ? (
        <div className="cs">
          <p className="cs__done">보냈습니다. 밴디가 확인하고 {replyTo.trim() ? '적어 주신 메일로' : ''} 답장드리겠습니다.</p>
          <Button block onClick={close}>
            닫기
          </Button>
        </div>
      ) : (
        <div className="cs">
          <div className="cs__kinds">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                className={`cs-chip${kind === k.id ? ' cs-chip--on' : ''}`}
                aria-pressed={kind === k.id}
                onClick={() => setKind(k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>
          <textarea
            className="cs__text"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, 2000))}
            placeholder={
              kind === 'bug'
                ? '어느 화면에서 무엇을 눌렀더니 어떻게 됐는지 적어 주세요.'
                : '궁금한 점을 적어 주세요.'
            }
            rows={6}
          />
          <label className="cs__label">
            답장 받을 메일{signedIn ? ' (선택)' : ''}
            <input
              className="lui-input"
              type="email"
              inputMode="email"
              value={replyTo}
              onChange={(e) => setReplyTo(e.target.value.slice(0, 120))}
              placeholder="name@example.com"
            />
          </label>
          {!emailOk && <p className="cs__err">메일 주소 형식이 올바르지 않습니다.</p>}
          {error && <p className="cs__err">{error}</p>}
          <Button block onClick={() => void send()} disabled={!ready || state === 'sending'}>
            {state === 'sending' ? '보내는 중…' : '보내기'}
          </Button>
          <p className="cs__note">밴디 메일로 전달됩니다. 운영자 연락처는 공개하지 않습니다.</p>
        </div>
      )}
    </Sheet>
  )
}
