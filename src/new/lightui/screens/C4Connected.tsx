import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Button from '../components/Button.tsx'
import Face from '../components/Face.tsx'
import ConnectedResult from '../components/ConnectedResult.tsx'
import { P } from '../paths.ts'
import { DEMO } from '../demo.ts'
import { useMembership } from '../auth/membership.ts'
import { exchangeDate, useExchange } from '../clubs/exchange.ts'
import { useClubLogos } from '../clubs/logos.ts'
import { subjectParticle, withParticle } from '../korean.ts'

/**
 * C4 연결되었어요 (성사 순간) — Figma 267:2
 *
 * 평소에는 제안을 수락한 화면 위에 덮여 뜹니다(ConnectedResult).
 * 이 주소로 직접 들어오면 그 내용을 한 장짜리 화면으로 보여 줍니다.
 *
 * 데모 밖에서는 가장 최근에 맺은 교류를 서버에서 읽어 그립니다. 전에는
 * 누가 열어도 적어 둔 「멜로딕과 렉사」 가 떴고, 버튼도 렉사와의 기록과
 * 「3월 연합 공연」 으로 갔습니다. 실제 동아리는 맺은 적 없는 동아리와
 * 연결됐다는 말을 들었습니다.
 */
const C4Connected = () => {
  const navigate = useNavigate()

  if (DEMO) {
    return (
      <Phone>
        {/* 주소로 바로 들어오면 아래 두 버튼 말고는 나갈 길이 없어서 뒤로가기를 둡니다 */}
        <TopBar title="" fallback={P.clubs} />
        <ConnectedResult
          onSeeRecord={() => navigate(P.connection('lexa'))}
          secondaryLabel="3월 연합 공연 같이 지원"
          onSecondary={() => navigate(P.showNew)}
        />
      </Phone>
    )
  }

  return <RealConnected />
}

/** 데모 밖에서는 실제로 맺은 교류 가운데 가장 최근 것을 그립니다 */
const RealConnected = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  // 교류는 운영진이 맺습니다. 서버도 운영진에게만 목록을 줍니다
  const seat = membership?.role === 'manager' ? membership : null
  const exchange = useExchange(seat?.clubId)
  const logoOf = useClubLogos()
  // 최근에 맺은 순서로 옵니다 (`useExchange` 의 partners)
  const latest = exchange.partners[0]

  if (seat && latest) {
    const mine = seat.clubName
    const theirs = latest.clubName
    return (
      <Phone>
        <TopBar title="" fallback={P.connections} />
        <ConnectedResult
          badge={latest.since ? `${exchangeDate(latest.since)}에 맺은 교류` : '교류 중'}
          headline={[
            `${mine}${withParticle(mine)} ${theirs}${subjectParticle(theirs)}`,
            '연결되었어요',
          ]}
          pair={[
            <Face key="mine" initial={mine.slice(0, 1)} src={logoOf(seat.clubId)} />,
            <Face key="theirs" initial={theirs.slice(0, 1)} src={logoOf(latest.clubId)} />,
          ]}
          primaryLabel={`${theirs} 동아리 페이지 보기`}
          onSeeRecord={() => navigate(P.club(latest.clubId))}
          secondaryLabel="교류 동아리 모두 보기"
          onSecondary={() => navigate(P.connections)}
        />
      </Phone>
    )
  }

  /*
    그릴 교류가 없는 경우입니다. 까닭이 여럿이라 말도 따로 둡니다. 못
    물어본 것을 「없다」 고 하면, 교류를 맺어 둔 동아리가 끊긴 줄 압니다.

    운영진이 아닌 부원은 받은함을 못 엽니다. 그 사람에게 「없어요」 라고
    하면 틀린 말일 수 있어서, 누구나 볼 수 있는 동아리 페이지로 보냅니다.
    수락된 교류는 거기에 뜹니다.
  */
  const waiting = Boolean(seat) && exchange.state === 'loading'
  const unread = Boolean(seat) && exchange.state === 'off'
  const myClub = membership ? { id: membership.clubId, name: membership.clubName } : null

  return (
    <Phone>
      <TopBar title="최근 연결된 동아리" fallback={P.connections} />
      <div className="lui-body">
        <div className="c4-none">
          {waiting ? (
            <p className="c4-none__body">교류 동아리를 받아오는 중…</p>
          ) : unread && myClub ? (
            <div className="lui-card c4-none__card">
              <p className="c4-none__title">교류 동아리를 불러오지 못했어요</p>
              <p className="c4-none__body">
                맺어 둔 교류는 그대로 있습니다. 수락된 교류는 {myClub.name} 동아리 페이지에서도
                볼 수 있어요.
              </p>
              <Button block variant="ghost" onClick={() => void exchange.reload()}>
                다시 불러오기
              </Button>
              <Button block variant="ghost" onClick={() => navigate(P.club(myClub.id))}>
                {myClub.name} 페이지 보기
              </Button>
            </div>
          ) : seat ? (
            <div className="lui-card c4-none__card">
              <p className="c4-none__title">아직 연결된 동아리가 없어요</p>
              <p className="c4-none__body">
                다른 동아리 페이지에서 교류를 신청하시고, 상대가 수락하면 이 화면에 표시됩니다.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.clubs)}>
                동아리 둘러보기
              </Button>
            </div>
          ) : myClub ? (
            <div className="lui-card c4-none__card">
              <p className="c4-none__title">운영진에게 열리는 화면이에요</p>
              <p className="c4-none__body">
                교류는 동아리 운영진이 맺습니다. {myClub.name}의 교류 동아리는 동아리 페이지에서
                볼 수 있어요.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.club(myClub.id))}>
                {myClub.name} 페이지 보기
              </Button>
            </div>
          ) : (
            <div className="lui-card c4-none__card">
              <p className="c4-none__title">연결된 동아리가 없어요</p>
              <p className="c4-none__body">
                교류는 동아리끼리 맺습니다. 지금은 들어가 있는 동아리가 없어요.
              </p>
              <Button block variant="ghost" onClick={() => navigate(P.clubs)}>
                동아리 둘러보기
              </Button>
            </div>
          )}
        </div>
      </div>
    </Phone>
  )
}

export default C4Connected
