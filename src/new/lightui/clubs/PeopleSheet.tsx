import { useEffect, useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Face from '../components/Face.tsx'

type Person = { name: string; image: string; manager: boolean }

/** 동아리 페이지의 「부원」 · 「팔로워」 를 누르면 여는 명단 — 닉네임만 보입니다 */
const PeopleSheet = ({
  clubId,
  kind,
  onClose,
}: {
  clubId: string
  kind: 'members' | 'followers' | null
  onClose: () => void
}) => {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!kind) return
    let alive = true
    setPeople(null)
    setFailed(false)
    fetch('/api/clubs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'people', clubId, kind }),
    })
      .then(async (res) => JSON.parse(await res.text()) as { ok?: boolean; people?: Person[] })
      .then((d) => {
        if (!alive) return
        if (d.ok) setPeople(d.people ?? [])
        else setFailed(true)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [clubId, kind])

  return (
    <Sheet open={kind !== null} title={kind === 'followers' ? '팔로워' : '부원'} onClose={onClose}>
      {failed ? (
        <p className="lui-menu__note">명단을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>
      ) : !people ? (
        <p className="lui-menu__note">불러오는 중…</p>
      ) : people.length === 0 ? (
        <p className="lui-menu__note">아직 아무도 없습니다.</p>
      ) : (
        <ul className="lui-people">
          {people.map((p, i) => (
            <li key={i}>
              <span className="lui-people__face">
                <Face initial={p.name.slice(0, 1)} src={p.image} />
              </span>
              <span className="lui-people__name">{p.name}</span>
              {p.manager && <span className="lui-people__tag">운영진</span>}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

export default PeopleSheet
