import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Face from '../components/Face.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import InviteSheet from '../clubs/InviteSheet.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { useJoinInbox } from '../auth/joinInbox.ts'
import { useMembers } from '../auth/members.ts'
import { useMembership, type ClubRole } from '../auth/membership.ts'
import { getSession } from '../auth/kakao.ts'
import { membersCopy as t, type ClubMember } from '../../mocks/bandyLight.ts'
import './S26Members.css'

/**
 * S26 부원 — 운영진 권한을 주고 거두는 자리.
 *
 * 톡켓은 「스토어 관리자 등록」 에서 사람을 더해 권한을 줍니다. 대학 동아리는
 * 집행부가 해마다 바뀌는 게 다릅니다. 그래서 더하기만 있으면 안 되고 **넘기기**
 * 가 있어야 합니다 — 졸업하는 사람이 다음 사람에게 넘기고 빠지는 길.
 *
 * 규칙 하나만 지킵니다. 운영진은 0명이 될 수 없습니다. 마지막 한 명을 내리는
 * 길은 막고, 나가려는 사람에게는 넘길 사람을 먼저 고르게 합니다(S14).
 *
 * **부르는 것도 여기서 합니다.** 전에는 「마이 > 내 동아리의 참여 코드를
 * 단톡에 올려 주세요」 라고 다른 화면을 가리키기만 했습니다. 부원이 없는
 * 동아리가 이 화면에 와서 할 수 있는 일이 없었습니다 — 코드가 여기 없으니까요.
 */
const S26Members = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const { members, managers, alone, promote, demote, remove, handOverSeat, setTitle } = useMembers()
  /** 내보낼지 묻는 중인 부원 */
  const [removing, setRemoving] = useState<ClubMember | null>(null)
  /** 직책을 적는 시트 — 누구 것인지와 적고 있는 글 */
  const [titling, setTitling] = useState<{ m: ClubMember; text: string; realName: string } | null>(
    null,
  )
  const { pending } = useJoinInbox()
  const { membership, setMembership } = useMembership()
  /** 확인 시트에 올려 둔 사람. 올릴 건지 내릴 건지도 같이 */
  const [ask, setAsk] = useState<{ m: ClubMember; to: 'manager' | 'member' } | null>(null)
  /**
   * 초대 시트. null 이면 닫혀 있습니다.
   *
   * `as` 는 「운영진 초대」 처럼 **이미 정하고 들어온** 자리에서만 들고
   * 옵니다. 그냥 열 때는 비워 둡니다 — 잡아 둔 자리가 있으면 그게 보여야지,
   * 여는 것만으로 지워지면 안 됩니다.
   */
  const [invite, setInvite] = useState<{ as?: ClubRole } | null>(null)
  /** 내 운영진 자리를 넘기는 시트. 고른 사람의 id 를 들고 있습니다 */
  const [handing, setHanding] = useState(false)
  const [heir, setHeir] = useState<string | null>(null)

  /**
   * 부르는 것은 운영진만 합니다 (서버도 같은 것을 봅니다 — `not_manager`).
   * 참여 코드는 소속에 들어 있습니다(`membership.ts`) — 여기서 다시 만들지
   * 않습니다. 기기마다 다른 코드가 나오면 아무 뜻이 없습니다.
   */
  const club = membership?.role === 'manager' ? membership : null

  const mates = members.filter((m) => m.role === 'member')
  const lastOne = managers.length <= 1
  /*
    자리를 넘겨받을 수 있는 사람은 **부원**뿐입니다. 「나 말고 전부」 로 세고 있어서
    이미 운영진인 사람이 넘겨받을 사람 목록에 떴습니다 — 운영진이 다섯인 동아리는
    네 명이 전부 운영진인데도 「누구에게 넘길까요」 에 서 있었습니다.
  */
  const heirs = mates
  const mine = members.find((m) => m.me)
  const picked = heirs.find((m) => m.id === heir)

  const closeHandOver = () => {
    setHanding(false)
    setHeir(null)
  }

  const row = (m: ClubMember) => {
    const isManager = m.role === 'manager'
    // 마지막 운영진은 내릴 수 없습니다 — 버튼을 두고 막는 대신 까닭을 적습니다
    const blocked = isManager && lastOne
    return (
      <ListRow
        key={m.id}
        // 명단에서 사진이 있는 건 나뿐입니다 — 남의 사진은 받아 둔 적이 없습니다
        avatar={m.me ? <Face initial={m.initial} src={getSession()?.profileImage} /> : m.initial}
        title={
          <>
            {m.name}
            {/* 닉네임만으로는 누가 누군지 헷갈립니다 */}
            {m.realName && <span className="s26__real">{m.realName}</span>}
            {m.me && <span className="s26__me">나</span>}
          </>
        }
        sub={[m.title, m.sub, m.joined].filter(Boolean).join(' · ')}
        // 이름 쪽을 누르면 직책을 적습니다 (운영진만)
        {...(club
          ? {
              onClick: () => setTitling({ m, text: m.title ?? '', realName: m.realName ?? '' }),
              slotInteractive: true,
            }
          : {})}
        slot={
          blocked ? (
            <span className="s26__locked">{t.lastManager}</span>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="s26__act"
              onClick={() => setAsk({ m, to: isManager ? 'member' : 'manager' })}
            >
              {isManager ? (m.me ? '부원으로 돌아가기' : t.demote) : t.promote}
            </Button>
          )
        }
      />
    )
  }

  return (
    <Phone>
      <TopBar title={t.title} />
      <div className="lui-body">
        <div className="s26">
          <div className="s26__gap-14" />

          {/* 부르는 자리를 맨 위에 둡니다. 코드가 마이 > 내 동아리에만 있어서,
              부원을 부르려면 이 화면에서 나가야 했습니다 */}
          {club && (
            <>
              <button
                type="button"
                className="lui-card s26-invite"
                onClick={() => setInvite({})}
              >
                <span className="s26-invite__text">
                  <span className="s26-invite__title">부원 초대</span>
                  <span className="s26-invite__sub">
                    참여 코드 {club.code} · 복사해서 단체 채팅방에 공유하기
                  </span>
                </span>
                <Icon name="chevron-right" size={18} className="s26-invite__chev" />
              </button>
              <div className="s26__gap-26" />
            </>
          )}

          {/* 운영진이 한 명이면 그 사람이 사라질 때 동아리가 잠깁니다.
              겁주려는 게 아니라 졸업 시즌마다 실제로 일어나는 일입니다 */}
          {alone && (
            <>
              <div className="lui-card s26-alone">
                <p className="s26-alone__title">{t.aloneTitle}</p>
                <p className="s26-alone__body">{t.aloneBody(managers[0]?.name ?? '운영진')}</p>
                {/* 「한 명 더 올려 두세요」 라고만 하면, 올릴 사람이 없는 동아리는
                    할 수 있는 일이 없습니다. 아직 없는 사람을 부르는 길을 둡니다 */}
                {club && (
                  <Button variant="ghost" onClick={() => setInvite({ as: 'manager' })}>
                    운영진 초대
                  </Button>
                )}
              </div>
              <div className="s26__gap-26" />
            </>
          )}

          <SectionHeader title="운영진" aside={`${managers.length}명`} />
          <div className="lui-card s26__group">{managers.map(row)}</div>

          {/*
            「내 운영진 자리를 넘기려면 어떻게 하나」 에 답이 없었습니다. 길이
            둘 있었는데 둘 다 이 화면에 그렇게 적혀 있지 않았습니다 — 한 명을
            올리고 나를 내리는 두 걸음이거나, 마이에서 **나가면서** 넘기는 것.
            졸업하는 집행부가 하려는 것은 보통 「넘기고 부원으로 남기」 입니다.
          */}
          {club && (
            <>
              <div className="s26__gap-14" />
              <button type="button" className="s26__hand" onClick={() => setHanding(true)}>
                <span className="s26__hand-title">
                  {lastOne ? '운영진 권한 넘기기' : '운영진 그만두기'}
                </span>
                <span className="s26__hand-sub">
                  {lastOne
                    ? '선택한 부원이 운영진이 되고, 나는 부원으로 돌아갑니다'
                    : `나는 부원으로 돌아가고, 다른 운영진 ${managers.length - 1}명이 계속 운영합니다`}
                </span>
              </button>
            </>
          )}

          <div className="s26__gap-26" />
          <SectionHeader title="부원" aside={`${mates.length}명`} />
          {mates.length === 0 ? (
            <div className="lui-card s26-empty">
              <p className="s26-empty__body">
                {pending.length > 0
                  ? `아직 부원이 없습니다. 신청한 ${pending.length}명을 수락하시면 부원으로 등록됩니다.`
                  : '아직 부원이 없습니다. 아래에서 참여 코드를 보내면 가입할 수 있습니다.'}
              </p>
              {/* 막다른 길을 두지 않습니다 — 보고 있는 자리에서 부를 수 있어야 합니다 */}
              <div className="s26-empty__acts">
                {pending.length > 0 && (
                  <Button variant="ghost" onClick={() => navigate(P.joinRequests)}>
                    들어온 신청 보기
                  </Button>
                )}
                {club && <Button onClick={() => setInvite({})}>부원 초대</Button>}
              </div>
            </div>
          ) : (
            <div className="lui-card s26__group">{mates.map(row)}</div>
          )}

          <div className="s26__gap-22" />
          <p className="s26__note">{t.note}</p>
        </div>
      </div>

      {/* 돈이 오가는 권한이라 한 번 묻습니다 — 무엇이 열리고 닫히는지까지 적습니다 */}
      <Sheet
        open={ask !== null}
        title={
          ask
            ? ask.to === 'manager'
              ? t.promoteAsk(ask.m.name)
              : ask.m.me
                ? '부원으로 돌아갈까요?'
                : t.demoteAsk(ask.m.name)
            : ''
        }
        onClose={() => setAsk(null)}
      >
        <p className="lui-menu__note">
          {ask?.to === 'manager' ? t.promoteBody : t.demoteBody}
        </p>
        <div className="s26__ask">
          <Button variant="ghost" onClick={() => setAsk(null)}>
            취소
          </Button>
          <Button
            /* 규칙 7 — 내리는 쪽만 빨강. 올리는 건 되돌릴 수 있습니다 */
            variant={ask?.to === 'manager' ? 'primary' : 'danger'}
            onClick={() => {
              if (!ask) return
              if (ask.to === 'manager') promote(ask.m.id)
              else {
                demote(ask.m.id)
                // 내가 내려왔으면 이 화면도 닫혀야 합니다 — 운영 권한은 하나의 값입니다
                if (ask.m.me && membership) setMembership({ ...membership, role: 'member' })
              }
              setAsk(null)
            }}
          >
            {ask?.to === 'manager' ? '지정' : ask?.m.me ? '돌아가기' : '변경'}
          </Button>
        </div>
      </Sheet>
      {/* 직책 — 권한과는 따로, 명단에 같이 표시되는 말 */}
      <Sheet
        open={titling !== null}
        title={titling ? `${titling.m.name} 님` : ''}
        onClose={() => setTitling(null)}
      >
        <span className="s26__field">실명</span>
        <input
          className="lui-input"
          value={titling?.realName ?? ''}
          onChange={(e) =>
            setTitling((now) => (now ? { ...now, realName: e.target.value.slice(0, 20) } : now))
          }
          placeholder="예) 홍길동"
          maxLength={20}
        />
        <p className="lui-menu__note">
          명단에서 닉네임 옆에 표시됩니다. 본인이 프로필에 실명을 입력하면 그 이름이 먼저 보입니다.
        </p>
        <span className="s26__field">직책</span>
        <p className="lui-menu__note">
          회장 · 총무처럼 동아리에서 부르는 직책을 입력해 주세요. 명단에 같이 표시됩니다. 운영진
          권한과는 상관없고, 비워 두시면 지워집니다.
        </p>
        <input
          className="lui-input"
          value={titling?.text ?? ''}
          onChange={(e) =>
            setTitling((now) => (now ? { ...now, text: e.target.value.slice(0, 12) } : now))
          }
          placeholder="예) 회장"
          maxLength={12}
        />
        <div className="s26__titles">
          {['회장', '부회장', '총무'].map((word) => (
            <button
              key={word}
              type="button"
              className={`s26-title${titling?.text === word ? ' s26-title--on' : ''}`}
              onClick={() => setTitling((now) => (now ? { ...now, text: word } : now))}
            >
              {word}
            </button>
          ))}
        </div>
        <div className="s26__ask">
          <Button variant="ghost" onClick={() => setTitling(null)}>
            취소
          </Button>
          <Button
            onClick={() => {
              if (titling) setTitle(titling.m.id, titling.text, titling.realName)
              setTitling(null)
            }}
          >
            저장
          </Button>
        </div>
        {/* 부원만 내보낼 수 있습니다. 운영진은 먼저 운영진에서 빼야 합니다 */}
        {titling && !titling.m.me && titling.m.role !== 'manager' && (
          <button
            type="button"
            className="s26__remove"
            onClick={() => {
              setRemoving(titling.m)
              setTitling(null)
            }}
          >
            동아리에서 내보내기
          </button>
        )}
      </Sheet>
      {/* 내보내기 — 되돌리려면 다시 받아야 하니 한 번 묻습니다 */}
      <Sheet
        open={removing !== null}
        title={removing ? `${removing.name} 님을 내보낼까요?` : ''}
        onClose={() => setRemoving(null)}
      >
        <p className="lui-menu__note">
          부원 명단에서 빠집니다. 이분이 초대 링크로 다시 신청하면 「들어온 신청」 에
          표시됩니다.
        </p>
        <div className="s26__ask">
          <Button variant="ghost" onClick={() => setRemoving(null)}>
            취소
          </Button>
          <Button
            variant="destroy"
            onClick={() => {
              if (removing) remove(removing.id)
              setRemoving(null)
            }}
          >
            내보내기
          </Button>
        </div>
      </Sheet>
      {/* 넘기는 것은 내 권한이 사라지는 일입니다 — 누구에게 가는지까지 보고 누릅니다 */}
      <Sheet
        open={handing}
        title={
          picked
            ? `${picked.name} 님에게 넘길까요?`
            : lastOne
              ? '누구에게 넘길까요?'
              : '운영진을 그만둘까요?'
        }
        onClose={closeHandOver}
      >
        <p className="lui-menu__note">
          {picked
            ? `${picked.name} 님이 공연을 올리고 정산까지 하게 됩니다. 나는 부원으로 남고 운영 화면은 볼 수 없습니다.`
            : !lastOne
              ? `다른 운영진 ${managers.length - 1}명이 계속 운영합니다. 나는 부원으로 남고 운영 화면은 볼 수 없습니다.${
                  heirs.length > 0 ? ' 운영진 권한을 부원 한 명에게 넘기시려면 아래에서 선택해 주세요.' : ''
                }`
              : heirs.length === 0
                ? '아직 우리 동아리에 부원이 없습니다. 부원을 먼저 초대한 뒤 넘겨 주세요. 운영진이 0명이 되면 공연을 올리거나 정산을 받을 수 없습니다.'
                : '넘길 부원을 선택해 주세요. 넘겨도 나는 부원으로 남습니다.'}
        </p>

        {heirs.length > 0 && (
          <div className="s26__heirs">
            {heirs.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`s26-heir${heir === m.id ? ' s26-heir--on' : ''}`}
                onClick={() => setHeir(m.id)}
                aria-pressed={heir === m.id}
              >
                <span className="s26-heir__avatar">{m.initial}</span>
                <span className="s26-heir__main">
                  <span className="s26-heir__name">{m.name}</span>
                  <span className="s26-heir__sub">
                    {[m.role === 'manager' ? '운영진' : '부원', m.sub].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="s26-heir__dot" aria-hidden />
              </button>
            ))}
          </div>
        )}

        <div className="s26__ask">
          <Button variant="ghost" onClick={closeHandOver}>
            취소
          </Button>
          {!lastOne && !heir ? (
            /* 운영진이 더 있으면 넘기지 않고 물러날 수 있습니다 */
            <Button
              variant="danger"
              onClick={() => {
                if (mine) demote(mine.id)
                if (membership) setMembership({ ...membership, role: 'member' })
                closeHandOver()
                goBack(P.me)
              }}
            >
              그만두기
            </Button>
          ) : heirs.length === 0 ? (
            /* 막다른 길을 두지 않습니다 — 넘길 사람이 없으면 부르는 데서 시작합니다 */
            <Button
              onClick={() => {
                closeHandOver()
                setInvite({ as: 'manager' })
              }}
            >
              운영진 초대
            </Button>
          ) : (
            <Button
              variant="danger"
              disabled={!heir}
              onClick={() => {
                if (!heir) return
                if (handOverSeat(heir) && membership) {
                  setMembership({ ...membership, role: 'member' })
                }
                closeHandOver()
                // 운영 화면이 닫힙니다 — 권한이 없는 화면에 남겨 두지 않습니다
                goBack(P.me)
              }}
            >
              넘기기
            </Button>
          )}
        </div>
      </Sheet>

      {club && (
        <InviteSheet
          clubId={club.clubId}
          clubName={club.clubName}
          code={club.code}
          defaultRole={invite?.as}
          open={invite !== null}
          onClose={() => setInvite(null)}
        />
      )}
      {/* 운영 화면의 집은 운영 탭입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S26Members
