import { useState } from 'react'
import Sheet from './Sheet.tsx'
import Icon from './Icon.tsx'
import './PickerField.css'

/**
 * 눌러서 고르는 칸 — 목록에 없으면 적은 그대로.
 *
 * 전에는 그냥 입력칸이었습니다. 치기 전에는 목록이 안 나와서, 학교가
 * 171개나 들어 있어도 화면만 보면 칩 네 개가 전부로 보였습니다. 무엇을
 * 칠 수 있는지 모르는 채로 치라는 꼴이라, 아무도 검색을 못 썼습니다.
 *
 * 그래서 누르면 목록이 통째로 열리는 시트입니다. 위에서 좁히고, 눌러서
 * 고르고, 목록에 없으면 적은 그대로 씁니다.
 *
 * 온보딩 안에 있던 것을 꺼냈습니다 — 프로필 고치기도 같은 칸을 쓰는데,
 * 베껴 두면 한쪽만 고쳐지는 날이 옵니다.
 */

/** 띄어쓰기·대소문자는 무시하고 견줍니다 — 「서울 과기대」 로 쳐도 찾히게 */
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()

const PickerField = ({
  label,
  value,
  onChange,
  options,
  placeholder,
  sheetTitle,
  bad,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder: string
  sheetTitle: string
  /** 빈 채로 「다음」 을 눌렀을 때 빨갛게 */
  bad?: boolean
}) => {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')

  const nq = norm(q)
  const matches = nq ? options.filter((o) => norm(o).includes(nq)) : options
  // 적은 것과 똑같은 항목이 목록에 없으면 「그대로 쓰기」 를 내어 줍니다
  const typed = q.trim()
  const exact = matches.some((o) => norm(o) === nq)

  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
    setQ('')
  }

  return (
    <>
      <span className="ob__label">{label}</span>
      <button
        type="button"
        className={`ob-pick${value ? ' ob-pick--filled' : ''}${bad ? ' ob-pick--bad' : ''}`}
        onClick={() => setOpen(true)}
      >
        <span className="ob-pick__value">{value || placeholder}</span>
        <Icon name="chevron-right" size={17} className="ob-pick__chev" />
      </button>

      <Sheet open={open} title={sheetTitle} onClose={() => setOpen(false)}>
        <input
          className="lui-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="이름으로 찾기"
          autoComplete="off"
          autoFocus
        />
        <p className="ob-pick__count">{nq ? `${matches.length}개` : `전체 ${options.length}개`}</p>

        <div className="ob-pick__list">
          {matches.slice(0, 80).map((o) => (
            <button
              key={o}
              type="button"
              className={`ob-pick__row${o === value ? ' ob-pick__row--on' : ''}`}
              onClick={() => pick(o)}
            >
              {o}
            </button>
          ))}

          {matches.length > 80 && (
            <p className="ob-pick__more">
              {matches.length - 80}개 더 있습니다. 이름을 더 적어 좁혀 주세요.
            </p>
          )}

          {typed && !exact && (
            <button type="button" className="ob-pick__row ob-pick__row--new" onClick={() => pick(typed)}>
              목록에 없습니다 — <b>{typed}</b> 그대로 쓰기
            </button>
          )}

          {matches.length === 0 && !typed && <p className="ob-pick__more">목록이 비어 있습니다.</p>}
        </div>
      </Sheet>
    </>
  )
}

export default PickerField
