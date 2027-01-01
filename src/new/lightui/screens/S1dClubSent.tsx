import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone'
import TopBar from '../components/TopBar'
import Button from '../components/Button'
import { P } from '../paths'
import { useClubJoin, forgetClubJoin } from '../auth/clubJoin'
import { useMembership } from '../auth/membership'
import './S1dClubSent.css'

/**
 * 참여 신청을 보냈습니다 — 운영진이 받아 주기를 기다리는 화면.
 *
 * 거절은 반드시 말해 줍니다. 조용히 끝나면 보낸 사람은 고장 난 줄 알고
 * 다시 보냅니다.
 *
 * 동아리 **등록**은 이제 여기로 오지 않습니다. 기다릴 게 없어졌습니다 —
 * 등록하면 그 자리에서 내 동아리고 내가 운영자입니다 (S1cClubPick).
 */
const S1dClubSent = () => {
  const navigate = useNavigate()
  const req = useClubJoin()
  const { memberships } = useMembership()

  if (!req) {
    return (
      <Phone>
        <TopBar title="동아리" back={P.clubPick()} />
        <div className="lui-body">
          <p className="s1d__none">신청한 내역이 없습니다.</p>
        </div>
        <div className="lui-bottombar">
          <Button block onClick={() => navigate(P.clubPick())}>
            우리 동아리 찾기
          </Button>
        </div>
      </Phone>
    )
  }

  // 받아 줬거나 거절당했으면 「확인 중」 을 계속 보여 줄 수 없습니다
  if (req.state !== 'pending') {
    const ok = req.state === 'approved'
    // 운영진 코드로 왔으면 승인 없이 운영진입니다 — 「부원이 되었습니다」 라고 하면 틀린 말입니다
    const runs = ok && memberships.some((m) => m.clubId === req.clubId && m.role === 'manager')
    return (
      <Phone>
        <TopBar title="참여 신청" />
        <div className="lui-body">
          <div className="s1d">
            <span className={`s1d__badge${ok ? '' : ' s1d__badge--off'}`}>
              {/* 초대 링크로 온 사람은 누가 받아 준 것이 아닙니다 */}
              {ok
                ? req.already
                  ? '이미 부원입니다'
                  : runs
                    ? '운영진으로 가입했습니다'
                    : req.code
                      ? '초대로 가입했습니다'
                      : '승인됐습니다'
                : '거절됐습니다'}
            </span>
            <h1 className="s1d__title">
              <b>{req.clubName}</b>
              {ok ? (
                <>
                  <br />
                  {runs ? '운영진이 되었습니다' : req.already ? '부원입니다' : '부원이 되었습니다'}
                </>
              ) : (
                <>
                  {' '}
                  신청이
                  <br />
                  승인되지 않았습니다
                </>
              )}
            </h1>
            <p className="s1d__lead">
              {ok
                ? runs
                  ? '운영 탭에서 공연과 부원을 관리할 수 있습니다.'
                  : req.already
                    ? '이미 가입한 동아리입니다. 동아리 탭에서 바로 볼 수 있습니다.'
                    : '동아리 탭에 우리 동아리가 표시되고, 공연 소식이 알림으로 전달됩니다.'
                : req.reason ||
                  '거절 사유가 입력되지 않았습니다. 동아리 운영진에게 물어보거나 다시 신청해 주세요.'}
            </p>
          </div>
        </div>
        <div className="lui-bottombar lui-bottombar--stack">
          <Button block onClick={() => navigate(runs ? P.console : ok ? P.home : P.clubPick())}>
            {runs ? '운영 탭으로 가기' : ok ? '둘러보러 가기' : '다시 선택하기'}
          </Button>
          {ok && (
            <button type="button" className="s1d__cancel" onClick={() => forgetClubJoin()}>
              이 안내 닫기
            </button>
          )}
        </div>
      </Phone>
    )
  }

  return (
    <Phone>
      <TopBar title="참여 신청" />
      <div className="lui-body">
        <div className="s1d">
          <span className="s1d__badge">승인 대기 중</span>

          <h1 className="s1d__title">
            <b>{req.clubName}</b>에<br />
            참여를 신청했습니다
          </h1>

          <p className="s1d__lead">운영진이 승인하면 부원이 됩니다.</p>

          <div className="s1d__gap" />
          <div className="lui-card s1d-sum">
            <div className="s1d-sum__row">
              <span>동아리</span>
              <b>{req.clubName}</b>
            </div>
            {req.school && (
              <div className="s1d-sum__row">
                <span>학교</span>
                <b>{req.school}</b>
              </div>
            )}
            <div className="s1d-sum__row">
              <span>신청</span>
              <b>{new Date(req.at).toLocaleDateString('ko-KR')}</b>
            </div>
          </div>

          <div className="s1d__gap" />
          <p className="s1d__note">기다리는 동안에도 공연을 보고 예매할 수 있습니다.</p>
        </div>
      </div>

      {/* 버튼과 취소 링크를 한 줄에 두면 둘 다 버튼처럼 보입니다. 위아래로 쌓습니다. */}
      <div className="lui-bottombar lui-bottombar--stack">
        <Button block onClick={() => navigate(P.home)}>
          둘러보러 가기
        </Button>
        <button
          type="button"
          className="s1d__cancel"
          onClick={() => {
            forgetClubJoin()
            navigate(P.clubPick())
          }}
        >
          신청 취소하고 다시 선택하기
        </button>
      </div>
    </Phone>
  )
}

export default S1dClubSent
