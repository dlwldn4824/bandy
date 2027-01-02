import { useState } from 'react'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { useJoinInbox } from '../auth/joinInbox.ts'
import OtherClubJoins from '../auth/OtherClubJoins.tsx'
import { freshClub } from '../clubs/owner.ts'
import { approveJoin, rejectClubJoin } from '../auth/clubJoin.ts'
import { useMembers } from '../auth/members.ts'
import { useMembership } from '../auth/membership.ts'
import InviteSheet from '../clubs/InviteSheet.tsx'
import { joinInboxCopy as t, ourSchool, type JoinRequest } from '../../mocks/bandyLight.ts'
import './S27JoinRequests.css'

/**
 * S27 들어온 신청 — 참여 신청을 받아 주는 자리.
 *
 * 여기가 없어서 가입을 마쳐도 영영 관객이었습니다. 신청은 보내졌지만 받는
 * 쪽이 없었으니까요. 이 화면에서 받으면 부원 목록(S26)에 들어가고, 거기서
 * 운영진으로 올릴 수 있습니다.
 *
 * 운영진이 판단할 것은 하나입니다 — **아는 사람인가.** 자동으로 알아낼
 * 방법이 없어서, 학교가 우리와 같은지와 본인이 쓴 한마디를 같이 보여 주고
 * 다른 학교면 눈에 띄게 적습니다.
 *
 * 받을 때 고르는 역할의 기본값은 **그 사람이 넣은 코드**를 따릅니다. 운영진
 * 코드로 신청한 사람만 운영진이 눌린 채로 열립니다 (`clubs/invite.ts`).
 * 집행부를 넘길 때 「받기 → 부원 화면에서 올리기」 두 걸음을 걷지 않게.
 * 부원 코드를 보고 온 사람은 늘 부원으로 열립니다.
 */
const S27JoinRequests = () => {
  const { pending, done, accept, reject, mineId } = useJoinInbox()
  const { add } = useMembers()
  const { membership } = useMembership()
  const club = membership?.role === 'manager' ? membership : null
  const [ask, setAsk] = useState<{ r: JoinRequest; to: 'accept' | 'reject' } | null>(null)
  // 받을 때의 역할. 시트를 **열 때마다** 정합니다 — 한 번 운영진으로 받았다고
  // 다음 사람까지 운영진이 되면 안 됩니다
  const [asManager, setAsManager] = useState(false)
  const [inviting, setInviting] = useState(false)
  /** 고른 까닭. 직접 쓰기면 own 에 들어갑니다 */
  const [why, setWhy] = useState<string | null>(null)
  const [own, setOwn] = useState('')

  const close = () => {
    setAsk(null)
    setWhy(null)
    setOwn('')
  }

  const reason = why === t.reasonOwn ? own : (why ?? '')

  const card = (r: JoinRequest) => {
    // 견줄 곳은 신청받은 동아리의 학교입니다. 학교를 안 적은 사람은 다른 학교가 아닙니다
    const home = r.clubSchool ?? ourSchool
    const outside = Boolean(r.school) && Boolean(home) && r.school !== home
    // 목 세 줄과 섞이니 어느 것이 진짜인지 적습니다
    const real = r.id === mineId
    return (
      <div key={r.id} className="lui-card s27-req">
        <div className="s27-req__head">
          <span className="s27-req__avatar">{r.initial}</span>
          <span className="s27-req__who">
            <span className="s27-req__name">
              {r.name}
              {r.nick && <span className="s27-req__nick"> · {r.nick}</span>}
            </span>
            <span className="s27-req__sub">
              {[r.school, r.sub !== r.school ? r.sub : ''].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="s27-req__ago">{r.ago}</span>
        </div>

        {/* 규칙 7 — 다른 학교는 틀린 게 아니라 확인할 것이라, 빨강 대신 테두리 */}
        {real && <p className="s27-req__real">{t.realNote}</p>}
        {/* 누가 운영진 코드로 왔는지는 받기 전에 보여야 합니다 */}
        {r.invitedRole === 'manager' && <p className="s27-req__real">운영진 코드로 신청했습니다</p>}
        {r.byLink && r.invitedRole !== 'manager' && (
          <p className="s27-req__real">초대 링크로 신청했습니다. 실명을 확인한 뒤 승인해 주세요.</p>
        )}

        {outside && (
          <p className="s27-req__flag">
            <span className="s27-req__flagtag">{t.other}</span>
            {t.otherNote}
          </p>
        )}

        {r.word && <p className="s27-req__word">{r.word}</p>}

        <div className="s27-req__acts">
          <Button variant="ghost" onClick={() => setAsk({ r, to: 'reject' })}>
            {t.reject}
          </Button>
          <Button
            onClick={() => {
              // 운영진 코드로 온 사람만 운영진으로 — 사람이 여기서 다시 고를 수 있습니다
              setAsManager(r.invitedRole === 'manager')
              setAsk({ r, to: 'accept' })
            }}
          >
            {t.accept}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <Phone>
      <TopBar title={t.title} />
      <div className="lui-body">
        <div className="s27">
          <div className="s27__gap-14" />
          {/* 보고 있는 동아리 것만 보이는 화면이라, 다른 동아리에 온 신청을 먼저 알립니다 */}
          <OtherClubJoins />

          {pending.length === 0 ? (
            <div className="lui-card s27-empty">
              <p className="s27-empty__title">{freshClub.joins}</p>
              <p className="s27-empty__body">{freshClub.joinsBody}</p>
              {/* 기다리는 것 말고 할 수 있는 일을 둡니다 — 부르면 신청이 옵니다 */}
              {club && <Button onClick={() => setInviting(true)}>{t.invite}</Button>}
            </div>
          ) : (
            <>
              <p className="s27__line">{t.waiting(pending.length)}</p>
              <div className="s27__gap-14" />
              <div className="s27__list">{pending.map(card)}</div>
            </>
          )}

          {done.length > 0 && (
            <>
              <div className="s27__gap-26" />
              <SectionHeader title={t.doneTitle} aside={String(done.length)} />
              <div className="lui-card s27__done">
                {done.map((r) => (
                  <div key={r.id} className="s27-done">
                    <span className="s27-done__name">{r.name}</span>
                    <span className="s27-done__state">
                      {r.state === 'approved' ? '승인됨' : '거절'} · {t.told}
                    </span>
                    {r.why && <span className="s27-done__why">{r.why}</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="s27__gap-22" />
          <p className="s27__note">{t.note}</p>
        </div>
      </div>

      <Sheet
        open={ask !== null}
        title={ask ? (ask.to === 'accept' ? t.acceptAsk(ask.r.name) : t.rejectAsk(ask.r.name)) : ''}
        onClose={close}
      >
        <p className="lui-menu__note">{ask?.to === 'accept' ? t.acceptBody : t.rejectBody}</p>

        {/* 운영진이 눌린 채로 열린 까닭을 적습니다 — 모르고 누르면 돈이 오가는
            권한이 그냥 넘어갑니다 */}
        {ask?.to === 'accept' && ask.r.invitedRole === 'manager' && (
          <p className="s27__held">운영진 코드로 신청한 사람입니다. 운영진이 아니라면 「부원으로」 를 눌러 주세요.</p>
        )}

        {/* 다음 집행부를 받는 것과 신입을 받는 것이 똑같이 생겼었습니다.
            기본은 부원이고, 운영진 코드로 신청한 사람만 운영진입니다 */}
        {ask?.to === 'accept' && (
          <div className="s27__roles">
            <button
              type="button"
              className={`s27-role${asManager ? '' : ' s27-role--on'}`}
              onClick={() => setAsManager(false)}
            >
              <b>부원으로</b>
              <span>공연과 부원 목록을 봅니다</span>
            </button>
            <button
              type="button"
              className={`s27-role${asManager ? ' s27-role--on' : ''}`}
              onClick={() => setAsManager(true)}
            >
              <b>운영진으로</b>
              <span>공연을 올리고 정산까지 합니다</span>
            </button>
          </div>
        )}

        {ask?.to === 'reject' && (
          <div className="s27__reasons">
            {[...t.reasons, t.reasonOwn].map((r) => (
              <button
                key={r}
                type="button"
                className={`s27-reason${why === r ? ' s27-reason--on' : ''}`}
                onClick={() => setWhy(r)}
                aria-pressed={why === r}
              >
                {r}
              </button>
            ))}
            {why === t.reasonOwn && (
              <textarea
                className="s27__own"
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                placeholder={t.reasonPlaceholder}
                rows={2}
              />
            )}
          </div>
        )}

        <div className="s27__ask">
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          {ask?.to === 'accept' ? (
            <Button
              onClick={() => {
                if (!ask) return
                if (ask.r.id === mineId) {
                  // 신청한 사람이 곧 나라서 부원 목록에 또 세우지 않습니다
                } else {
                  accept(ask.r.id, asManager ? 'manager' : 'member')
                  // 받으면 바로 부원 목록에 섭니다 — 받았는데 어디에도 없으면 안 받은 것입니다
                  add({
                    id: ask.r.id,
                    initial: ask.r.initial,
                    name: ask.r.name,
                    sub: ask.r.sub,
                  })
                }
                // 받아 준 줄이 이 기기가 보낸 신청이면 소속까지 여기서 생깁니다.
                // 남의 신청을 받아 줬다고 운영진 자신의 소속이 바뀌면 안 되므로
                // approveJoin 이 id 를 맞춰 보고 아니면 아무것도 하지 않습니다.
                approveJoin(ask.r.id)
                close()
              }}
            >
              {t.accept}
            </Button>
          ) : (
            <Button
              variant="danger"
              disabled={!reason.trim()}
              onClick={() => {
                if (!ask) return
                if (ask.r.id === mineId) rejectClubJoin(reason.trim())
                else reject(ask.r.id, reason)
                close()
              }}
            >
              {t.reject}
            </Button>
          )}
        </div>
      </Sheet>
      {club && (
        <InviteSheet
          clubId={club.clubId}
          clubName={club.clubName}
          code={club.code}
          open={inviting}
          onClose={() => setInviting(false)}
        />
      )}
      {/* 운영 화면의 집은 운영 탭입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S27JoinRequests
