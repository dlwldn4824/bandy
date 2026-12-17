import { useEffect, useState } from 'react'
import { getSession, pullProfile, pushProfile, saveProfile } from './kakao.ts'
import { hasAuthToken } from './bandyApi.ts'
import './OtherClubJoins.css'
import './RealNameAsk.css'

/**
 * 홈의 「실명을 적어 주세요」 — 실명을 받기 전에 가입한 사람에게.
 *
 * 부원 명단에 닉네임만 보여서 누가 누군지 헷갈렸습니다. 이제 가입할 때 실명을
 * 받지만, 그 전에 가입한 사람은 비어 있습니다. 운영진이 한 명씩 채우지 않아도
 * 되게 본인에게 묻습니다. 「나중에」 는 두지 않습니다 — 적을 때까지 보입니다.
 *
 * 서버에서 프로필을 읽은 뒤에 판단합니다. 기기 안의 값만 보면, 다른 기기에서
 * 이미 적은 사람에게도 잠깐 떴다가 사라집니다.
 */
const RealNameAsk = () => {
  const [need, setNeed] = useState(false)
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!hasAuthToken()) return
    let alive = true
    void pullProfile()
      .then((u) => {
        if (alive && u && u.onboarded && !String(u.realName || '').trim()) setNeed(true)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (saved) {
    return (
      <div className="ocj">
        <div className="ocj__row">
          <span className="ocj__main">
            <span className="ocj__title">실명을 저장했습니다</span>
            <span className="ocj__sub">동아리 부원 명단에서 닉네임 옆에 표시됩니다.</span>
          </span>
        </div>
      </div>
    )
  }
  if (!need) return null

  const value = name.trim()
  const save = () => {
    const session = getSession()
    if (!value || !session) return
    saveProfile({ ...session, realName: value })
    pushProfile({ realName: value })
    setSaved(true)
    window.setTimeout(() => setNeed(false), 4000)
  }

  return (
    <div className="ocj">
      <form
        className="ocj__row rna"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <span className="ocj__main">
          <span className="ocj__title">실명을 입력해 주세요</span>
          <span className="ocj__sub">동아리 부원 명단에서 닉네임 옆에 표시됩니다.</span>
          <input
            className="lui-input rna__input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="홍길동"
            autoComplete="name"
            maxLength={20}
          />
        </span>
        <button type="submit" className="ocj__go ocj__go--on" disabled={!value}>
          저장
        </button>
      </form>
    </div>
  )
}

export default RealNameAsk
