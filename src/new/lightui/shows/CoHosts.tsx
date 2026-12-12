import { useState } from 'react'
import { useClubDirectory } from '../clubs/directory.ts'
import type { CoHost } from './hostLine.ts'
import './CoHosts.css'

/** 서버와 같은 수입니다 (`CO_HOST_LIMIT`) */
const LIMIT = 8
const keyOf = (name: string) => name.replace(/\s+/g, '').toLowerCase()

/**
 * 주최 동아리 — 우리 동아리에, 함께 여는 동아리를 더합니다 (연합 공연).
 *
 * 우리 동아리는 고르는 값이 아니라 그대로 둡니다. 더하는 동아리는 이름을 치면
 * 밴디에 등록된 동아리가 아래에 뜨고, 없으면 친 이름 그대로 넣을 수 있습니다 —
 * 연합 공연의 상대가 다 가입해 있지는 않습니다.
 *
 * 올리는 것은 이름입니다. 입금 계좌와 입금 확인은 공연을 만든 동아리가 맡고,
 * 그 말을 칸 아래에 적어 둡니다.
 */
const CoHosts = ({
  hostId,
  hostName,
  value,
  onChange,
}: {
  hostId: string
  hostName: string
  value: CoHost[]
  onChange: (next: CoHost[]) => void
}) => {
  const clubs = useClubDirectory()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')

  const taken = new Set([keyOf(hostName), ...value.map((c) => keyOf(c.clubName))])
  const typed = q.trim()
  const found = typed
    ? clubs
        .filter((c) => c.id !== hostId && !taken.has(keyOf(c.name)))
        .filter((c) => keyOf(`${c.name}${c.school ?? ''}`).includes(keyOf(typed)))
        .slice(0, 6)
    : []
  /** 친 이름과 똑같은 등록 동아리가 있으면 그쪽을 고르게 합니다 */
  const canType =
    typed.length >= 2 && !taken.has(keyOf(typed)) && !found.some((c) => keyOf(c.name) === keyOf(typed))
  const full = value.length >= LIMIT

  const add = (c: CoHost) => {
    onChange([...value, c])
    setQ('')
    setOpen(false)
  }

  return (
    <div className="ch">
      <div className="ch__chips">
        <span className="ch__chip ch__chip--mine">{hostName || '우리 동아리'}</span>
        {value.map((c) => (
          <span key={`${c.clubId}:${c.clubName}`} className="ch__chip">
            {c.clubName}
            <button
              type="button"
              className="ch__x"
              aria-label={`${c.clubName} 빼기`}
              onClick={() => onChange(value.filter((v) => v !== c))}
            >
              ×
            </button>
          </span>
        ))}
        {!open && !full && (
          <button type="button" className="ch__add" onClick={() => setOpen(true)}>
            + 동아리 추가
          </button>
        )}
      </div>

      {open && (
        <div className="ch__find">
          <input
            className="lui-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="함께 공연하는 동아리 이름"
            maxLength={40}
            autoFocus
          />
          {found.map((c) => (
            <button
              key={c.id}
              type="button"
              className="ch__opt"
              onClick={() => add({ clubId: c.id, clubName: c.name })}
            >
              <span className="ch__opt-name">{c.name}</span>
              {c.school && <span className="ch__opt-sub">{c.school}</span>}
            </button>
          ))}
          {canType && (
            <button type="button" className="ch__opt" onClick={() => add({ clubId: '', clubName: typed })}>
              <span className="ch__opt-name">「{typed}」 추가</span>
              <span className="ch__opt-sub">밴디에 없는 동아리는 이름만 표시됩니다</span>
            </button>
          )}
          <button
            type="button"
            className="ch__close"
            onClick={() => {
              setQ('')
              setOpen(false)
            }}
          >
            닫기
          </button>
        </div>
      )}

      <p className="ch__hint">
        연합 공연이면 함께 공연하는 동아리를 추가하세요. 공연 화면과 티켓에 같이 표시됩니다. 예매
        입금은 {hostName || '우리 동아리'} 계좌로 받고, 입금 확인도 {hostName || '우리 동아리'}{' '}
        운영진이 합니다.
      </p>
    </div>
  )
}

export default CoHosts
