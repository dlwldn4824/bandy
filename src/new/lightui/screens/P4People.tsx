import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import ReportMenu from '../safety/ReportMenu.tsx'
import { useBlocked } from '../safety/report.ts'
import Button from '../components/Button.tsx'
import { nearbyPeople as np } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { useMyCard, useMyExchanges } from '../people/cards.ts'
import './P4People.css'

/**
 * P4 현장 네트워킹 — Figma 296:2 에서 버튼 구성을 바꿨습니다.
 *
 * 원래는 카드마다 검정 「인사하기」 가 있고 아래에도 검정 「휴대폰 맞대서 연결하기」 가 있어서
 * 한 화면에 똑같이 생긴 검정 버튼이 셋이었고, 셋 다 같은 P5 로 갔습니다.
 * 지금은 ① 맨 위 한 줄 = 아무나와 맞대기, ② 사람 카드 = 그 사람과 맞대기 로 나누고
 * 채운 버튼은 하나도 쓰지 않습니다. 카드 자체가 누르는 자리입니다.
 *
 * **「오늘 남긴 연결」 이 적어 둔 숫자였습니다.** 맞대기(P5)가 아무것도
 * 저장하지 않았으니 늘 수가 없었습니다. 이제 서버의 교환 기록을 읽습니다
 * (`people/cards.ts` — 서버에는 처음부터 있었고 부르는 화면이 없었습니다).
 *
 * 「오늘 여기 온 사람」 네 사람은 **데모에서만** 섭니다. 어느 공연에 누가
 * 와 있는지는 서버가 내주지 않습니다 — 내주면 티켓 하나로 그날 관객
 * 명단을 받아 가게 됩니다. 사람은 코드를 주고받아 만납니다.
 */
const P4People = () => {
  const navigate = useNavigate()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const { isBlocked } = useBlocked()
  // 차단은 「안 보이게」 가 핵심이라 목록에서 빼 줍니다
  const people = (DEMO ? np.people : []).filter((person) => !isBlocked(person.id))
  const { exchanges } = useMyExchanges()
  const { card } = useMyCard()

  const tapWith = (name?: string) =>
    navigate(name ? `${P.liveTap(showId)}?with=${encodeURIComponent(name)}` : P.liveTap(showId))

  return (
    <Phone>
      <TopBar
        back={P.live(showId)} title="오늘 여기 온 사람"
        right={
          <MoreMenu
            items={[
              { label: '방명록 보기', to: P.liveGuestbook(showId) },
              {
                label: '내 프로필 숨기기',
                note: '숨기면 이 공연 동안 다른 관객 목록에 뜨지 않습니다. 공연이 끝나면 저절로 풀립니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="p4">
          <div className="p4__gap-14" />
          <h1 className="p4__headline">
            {people.length > 0 ? (
              <>
                {np.headline[0]}
                <br />
                {np.headline[1]}
              </>
            ) : (
              <>
                오늘 만난 사람과
                <br />
                명함을 주고받아요
              </>
            )}
          </h1>

          <div className="p4__gap-14" />
          <p className="p4__lead">
            {people.length > 0
              ? np.lead
              : '코드 하나로 주고받습니다. 공연이 끝나도 남아요.'}
          </p>

          <div className="p4__gap-18" />
          {/* 주고받을 것이 있어야 만납니다 — 내 명함이 맨 위 */}
          <button type="button" className="p4-nfc" onClick={() => navigate(`${P.card}?show=${showId}`)}>
            <span className="p4-nfc__glyph" aria-hidden>
              <span />
              <span />
            </span>
            <span className="p4-nfc__main">
              <span className="p4-nfc__title">{card ? '내 명함 보여 주기' : '내 명함 만들기'}</span>
              <span className="p4-nfc__sub">
                {card ? `코드 ${card.shareCode} · QR 로 바로 주고받아요` : '이름과 한 줄이면 됩니다'}
              </span>
            </span>
            <Icon name="chevron-right" size={18} className="p4-nfc__chev" />
          </button>

          <div className="p4__gap-14" />
          {/* 아무나와 바로 — 채운 버튼 대신 한 줄 */}
          <button type="button" className="p4-nfc" onClick={() => tapWith()}>
            <span className="p4-nfc__glyph" aria-hidden>
              <span />
              <span />
            </span>
            <span className="p4-nfc__main">
              <span className="p4-nfc__title">{np.tapRow.title}</span>
              <span className="p4-nfc__sub">{np.tapRow.sub}</span>
            </span>
            <Icon name="chevron-right" size={18} className="p4-nfc__chev" />
          </button>

          <div className="p4__gap-18" />
          <div className="p4__list">
            {people.length === 0 && (
              <div className="lui-card p4__nolist">
                <p className="p4__none">
                  누가 와 있는지는 보여 주지 않습니다. 관객 명단이 통째로 넘어가는 길이 되니까요.
                  대신 만난 사람과 명함을 주고받습니다.
                </p>
                <Button variant="ghost" onClick={() => navigate(`${P.card}?show=${showId}`)}>
                  내 명함 열기
                </Button>
              </div>
            )}
            {people.map((person) => (
              <div key={person.id} className="lui-card p4-person">
                {/* 모르는 사람을 실제로 만나게 하는 화면이라 신고·차단이 카드마다 붙습니다 */}
                <div className="p4-person__report">
                  <ReportMenu
                    kind="profile"
                    targetId={person.id}
                    targetName={person.name}
                    compact
                  />
                </div>
                <button
                  type="button"
                  className="p4-person__tap"
                  onClick={() => tapWith(person.name)}
                >
                <span className="p4-person__head">
                  <span className="p4-person__avatar">{person.initial}</span>
                  <span className="p4-person__who">
                    <span className="p4-person__name">{person.name}</span>
                    <span className="p4-person__sub">{person.sub}</span>
                  </span>
                  <span className={`lui-pill${person.strong ? '' : ' lui-pill--soft'}`}>
                    {person.overlap}
                  </span>
                </span>

                <span className="p4-person__tags">
                  {person.tags.map((tag) => (
                    <span key={tag.label} className={`p4-tag${tag.on ? ' p4-tag--on' : ''}`}>
                      {tag.label}
                    </span>
                  ))}
                </span>

                {/* 「대화 미션」 이라는 머리말 없이, 말풍선 모양이 그 뜻을 합니다 */}
                <span className="p4-person__bubble">{person.mission}</span>

                <span className="p4-person__go">
                  맞대서 인사하기
                  <Icon name="chevron-right" size={15} />
                </span>
                </button>
              </div>
            ))}
          </div>

          <div className="p4__gap-26" />
          {/* 적어 둔 수(`madeCount`)를 보고 있었습니다 — 이제 서버에서 셉니다 */}
          <SectionHeader title="주고받은 명함" aside={`${exchanges.length}명`} />
          <div className="lui-card p4__made">
            {exchanges.length === 0 && (
              <p className="p4__none">
                아직 없어요. 위에서 내 명함을 열어 QR 을 보여 주거나, 상대 코드를 적으면 남습니다.
              </p>
            )}
            {exchanges.map((x) => (
              <ListRow
                key={x.card.id}
                avatar={(x.card.nickname || x.card.ownerName).slice(0, 1)}
                title={x.card.nickname || x.card.ownerName}
                sub={x.card.clubName || x.card.bio || '소개를 안 적은 사람'}
                chevron
                onClick={() => navigate(P.cardOf(x.card.shareCode))}
              />
            ))}
          </div>

          <div className="p4__gap-14" />
          <p className="p4__notice">{np.notice}</p>
          <div className="p4__gap-26" />
        </div>
      </div>
    </Phone>
  )
}

export default P4People
