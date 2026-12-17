import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { getMyShow } from '../shows/myShows.ts'
import { getMembership } from '../auth/membership.ts'
import { useMembers } from '../auth/members.ts'
import { whenText } from '../shows/myTickets.ts'
import { setCrew, setCrewFailMessage, useEventCrew } from '../shows/crew.ts'
import '../shows/crew.css'
import { useGoBack } from '../useGoBack.ts'

/**
 * S36 공연진 — 운영진이 **이 공연에 서는 부원을 고르는** 자리.
 *
 * 고른 사람은 공연 정보(셋리스트·시간·공연장)를 봅니다. 그것뿐입니다 —
 * 예매자 명단·입금 확인·정산은 운영진 자리에 그대로 둡니다. 공연 하나에
 * 서려고 운영진이 되면 그 권한이 공연이 끝나도 남습니다.
 *
 * 셋리스트는 여기서 적지 않습니다. 「공연 정보 수정」 의 「공연 소개 ·
 * 셋리스트」 한 곳입니다 — 적는 자리가 둘이면 어느 쪽이 참인지 모릅니다.
 */
const S36Crew = () => {
  const { showId = '' } = useParams()
  const mine = getMyShow(showId)
  // 공연에 적힌 주인을 먼저 봅니다. 보는 사람의 소속으로 물으면 남의
  // 공연 명단을 고치겠다고 하게 됩니다 (서버가 막지만 까닭이 헷갈립니다).
  const clubId = mine?.clubId || getMembership()?.clubId || ''
  const { load, reload } = useEventCrew(showId)
  const { members } = useMembers()

  const [picked, setPicked] = useState<string[]>([])
  const [parts, setParts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')
  const [saved, setSaved] = useState('')
  const goBack = useGoBack(P.showStage(showId))
  const [notMembers, setNotMembers] = useState<string[]>([])

  // 서버에 적힌 명단이 처음 값입니다
  useEffect(() => {
    if (load.state !== 'ready') return
    setPicked(load.crew.map((c) => c.userId))
    setParts(Object.fromEntries(load.crew.map((c) => [c.userId, c.part])))
  }, [load])

  const show = load.state === 'ready' ? load.show : null
  const when = show?.startsAt
    ? whenText(show.startsAt, show.venueName)
    : mine?.at
      ? `${mine.at} · ${mine.venue}`
      : ''

  /** 처음 값과 달라졌는가 — 안 달라졌으면 저장할 것이 없습니다 */
  const changed = useMemo(() => {
    if (load.state !== 'ready') return false
    const before = load.crew.map((c) => c.userId).slice().sort()
    const after = picked.slice().sort()
    if (before.length !== after.length) return true
    if (before.some((id, i) => id !== after[i])) return true
    return load.crew.some((c) => (parts[c.userId] ?? '') !== c.part)
  }, [load, picked, parts])

  const toggle = (id: string) => {
    setSaved('')
    setFailed('')
    setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))
  }

  const save = async () => {
    if (saving) return
    setSaving(true)
    setFailed('')
    setSaved('')
    setNotMembers([])
    try {
      const out = await setCrew(clubId, showId, picked, parts)
      setNotMembers(out.notMembers)
      // 저장하면 들어온 화면으로 나갑니다. 부원이 아니라서 빠진 사람이 있으면
      // 남습니다 — 조용히 나가면 다 들어간 줄 압니다
      if (out.notMembers.length === 0) {
        goBack()
        return
      }
      setSaved(
        out.crew.length > 0
          ? `${out.crew.length}명을 이 공연 공연진으로 저장했습니다.`
          : '공연진을 비웠습니다. 이 공연 정보를 볼 수 있는 사람은 운영진뿐입니다.',
      )
      reload()
    } catch (e) {
      setFailed(setCrewFailMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Phone>
      <TopBar fallback={P.showStage(showId)} title="공연진" />
      <div className="lui-body">
        <div className="cw">
          <div className="cw__gap-14" />
          <p className="cw__title">{show?.title || mine?.title || '이 공연'}</p>
          {when && <p className="cw__when">{when}</p>}

          <div className="cw__gap-22" />
          <p className="cw__note">
            선택한 사람은 이 공연의 셋리스트와 시간·공연장을 봅니다. 예매자 명단과 입금 확인은
            운영진만 볼 수 있습니다.
          </p>

          {load.state === 'loading' && (
            <>
              <div className="cw__gap-26" />
              <p className="cw__note">저장된 공연진을 불러오고 있습니다.</p>
            </>
          )}

          {(load.state === 'error' || load.state === 'denied') && (
            <>
              <div className="cw__gap-26" />
              <p className="cw__bad" role="alert">
                {load.message}
              </p>
              {load.state === 'error' && (
                <>
                  <div className="cw__gap-14" />
                  <Button variant="ghost" block onClick={reload}>
                    다시 불러오기
                  </Button>
                </>
              )}
            </>
          )}

          {load.state === 'ready' && (
            <>
              <div className="cw__gap-26" />
              <SectionHeader
                title="부원"
                aside={picked.length > 0 ? `${picked.length}명 선택` : undefined}
              />
              <div className="cw__list">
                {members.length === 0 && (
                  <p className="cw__note">
                    아직 부원이 없습니다. 「부원」 에서 참여 코드를 공유하시면 가입한 부원이 표시됩니다.
                  </p>
                )}
                {members.map((m) => {
                  const on = picked.includes(m.id)
                  return (
                    <div key={m.id}>
                      <button
                        type="button"
                        className={`cw-pick${on ? ' cw-pick--on' : ''}`}
                        aria-pressed={on}
                        onClick={() => toggle(m.id)}
                      >
                        <span className="cw-pick__main">
                          <span className="cw-pick__name">{m.name}</span>
                          <span className="cw-pick__sub">
                            {m.sub}
                            {m.role === 'manager' ? ' · 운영진' : ''}
                          </span>
                        </span>
                        <span className="cw-pick__mark">{on ? '공연진' : '선택'}</span>
                      </button>
                      {on && (
                        <input
                          className="cw-part"
                          value={parts[m.id] ?? ''}
                          maxLength={40}
                          placeholder="맡은 파트 (선택)"
                          onChange={(e) => {
                            setSaved('')
                            setParts((now) => ({ ...now, [m.id]: e.target.value }))
                          }}
                        />
                      )}
                    </div>
                  )
                })}
              </div>

              {notMembers.length > 0 && (
                <>
                  <div className="cw__gap-14" />
                  {/* 조용히 빠지면 저장된 줄 알고 넘어갑니다 */}
                  <p className="cw__bad" role="alert">
                    이 동아리 부원이 아니어서 {notMembers.length}명은 저장하지 못했습니다. 「부원」
                    에서 먼저 참여 신청을 승인해 주세요.
                  </p>
                </>
              )}
              {failed && (
                <>
                  <div className="cw__gap-14" />
                  <p className="cw__bad" role="alert">
                    {failed}
                  </p>
                </>
              )}
              {saved && !failed && (
                <>
                  <div className="cw__gap-14" />
                  <p className="cw__note">{saved}</p>
                </>
              )}

              <div className="cw__gap-22" />
              <Button block disabled={saving || !changed} onClick={() => void save()}>
                {saving ? '저장하고 있습니다' : changed ? '공연진 저장' : '저장할 것이 없습니다'}
              </Button>
              <div className="cw__gap-14" />
              <p className="cw__note">
                셋리스트는 「공연 정보 수정」 의 「공연 소개 · 셋리스트」 에서 입력합니다.
              </p>
            </>
          )}

          <div className="cw__gap-26" />
        </div>
      </div>
      <TabBar active="ops" />
    </Phone>
  )
}

export default S36Crew
