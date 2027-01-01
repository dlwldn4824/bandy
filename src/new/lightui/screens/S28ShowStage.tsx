import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import Sheet from '../components/Sheet.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import { STAGES, openChecklist, useStage, type SetStage } from '../shows/stage.ts'
import { useBankAccount } from '../pay/bankAccount.ts'
import { getMyShow, deleteShow, ShowHasReservations } from '../shows/myShows.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import { showWhen } from '../calendar.ts'
import ShareShowSheet from '../share/ShareShowSheet.tsx'
import { clubConsole as c, showMissing } from '../../mocks/bandyLight.ts'
import './S28ShowStage.css'

/**
 * S28 공연 상태 — 올렸다 · 판다 · 닫았다를 가릅니다.
 *
 * 공연을 만들면 곧바로 끝이었습니다. 아직 팀도 안 모인 공연이 예매를 받고,
 * 마감한 공연은 다시 열 길이 없었습니다.
 *
 * 화면에서 제일 중요한 건 **지금 누가 이 공연을 볼 수 있는가** 입니다.
 * 단계 이름만 적어 두면 「팀 모으는 중」 이 무슨 뜻인지 저마다 다르게
 * 읽습니다 — 단계마다 무엇이 열려 있는지를 같이 적습니다.
 */
const S28ShowStage = () => {
  const navigate = useNavigate()
  const goBack = useGoBack()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  // 모르는 공연이면 첫 공연으로 대신하지 않습니다 — 남의 공연 단계를 바꾸게 됩니다
  const mine = getMyShow(showId)
  const show = mine
    ? { id: mine.id, title: mine.title, when: `${showWhen(mine.at)} · ${mine.venue}`, at: mine.at }
    : [...c.upcoming, ...c.past].find((row) => row.id === showId)
  const t = c.stageCopy

  const { stage, locked, move } = useStage(show?.id ?? showId, show?.at)
  // 계좌를 등록하고 돌아오면 체크리스트가 그 자리에서 바뀌어야 합니다
  useBankAccount()
  // 공연 정보 수정 맨 아래 「공연 삭제」 에서 오면 바로 묻습니다
  const [params] = useSearchParams()
  const [ask, setAsk] = useState<'open' | 'close' | 'back' | 'remove' | null>(
    params.get('ask') === 'remove' ? 'remove' : null,
  )
  const [share, setShare] = useState(false)
  const [removing, setRemoving] = useState(false)
  /** 못 지운 까닭 — 예매가 걸려 있으면 몇 건인지 그 자리에서 */
  const [removeFail, setRemoveFail] = useState('')
  /**
   * 단계는 **서버에 적혀야** 참입니다. 못 적었으면 화면도 되돌리고 까닭을
   * 말합니다 — 화면에만 「예매 중」 이 떠 있으면 운영진은 열었다고 알고
   * 관객은 못 삽니다. 그게 전에 눌러도 아무 일 없던 그 버튼입니다.
   */
  const [why, setWhy] = useState('')
  const [moving, setMoving] = useState(false)

  /*
    값은 서버에 있습니다. 기기에 베껴 둔 공연(`myShows`)에는 값이 없어서,
    무료 공연인지 알 길이 없었습니다. 몰라서 계좌를 묻고, 무료로 여는
    동아리가 쓰지도 않을 계좌번호를 적어야 넘어갔습니다.
  */
  const remote = usePublicShow(showId)
  const price = remote.state === 'found' ? remote.sale?.price : undefined
  // 계좌는 그 공연을 연 동아리 것을 봅니다 — 운영진이 동아리 둘이면 서로 다릅니다
  const ownerClubId = mine?.clubId ?? (remote.state === 'found' ? remote.show.clubId : undefined)
  // 무료 공연이어도 값이 있는 굿즈 · 음료를 팔면 계좌가 있어야 합니다
  const shopPaid = remote.state === 'found' && remote.sale.shop.some((item) => item.price > 0)
  // 기기에 베껴 둔 공연에는 포스터 칸이 없습니다 — 올려 둔 포스터도 「없음」 으로 짚었습니다
  const poster = remote.state === 'found' ? remote.show.poster : undefined
  const need = openChecklist({ ...(show ?? {}), poster, price, clubId: ownerClubId, shopPaid })
  /**
   * 갖출 것은 **처음 열 때만** 봅니다. 한 번 연 공연을 닫았다가 다시 여는
   * 길까지 막으면, 실수로 닫은 운영진이 공연을 다시 만들어야 합니다 —
   * 되돌릴 수 있어야 한다는 말이 그 뜻입니다.
   */
  const ready = stage === 'closed' || need.every((n) => n.ok || n.soft)
  // 끝난 공연에는 예매 수가 없습니다 — 모양이 다른 목이라 갈라 읽습니다
  const sold = show && 'paid' in show ? show.paid : 0
  const total = show && 'total' in show ? show.total : sold

  const close = () => {
    setAsk(null)
    setRemoveFail('')
  }
  const go = async (next: SetStage) => {
    if (moving) return
    setMoving(true)
    setWhy('')
    const done = await move(next)
    setMoving(false)
    close()
    if (!done.ok) setWhy(done.why)
  }

  /**
   * 공연을 내립니다.
   *
   * 서버는 이 길을 처음부터 받고 있었는데 **부르는 화면이 하나도
   * 없었습니다.** 잘못 만든 공연이 둘러보기에 영원히 섰습니다.
   *
   * 표가 팔린 공연은 서버가 막습니다. 막혔다고만 하면 길이 없으니, 몇
   * 건이 걸렸는지와 **대신 무엇을 하면 되는지**를 같이 적습니다.
   */
  const remove = () => {
    setRemoveFail('')
    setRemoving(true)
    void deleteShow(show?.id ?? showId)
      .then(() => {
        close()
        goBack(P.console)
      })
      .catch((e) => {
        if (e instanceof ShowHasReservations) {
          setRemoveFail(
            `예매가 ${e.count}건 있어 삭제할 수 없습니다. ` +
              '공연이 취소됐다면 「마감」으로 바꿔 주세요. 이미 판매된 티켓은 유지됩니다.',
          )
        } else {
          setRemoveFail('삭제하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
        }
      })
      .finally(() => setRemoving(false))
  }

  if (!show) {
    return (
      <Phone>
        <TopBar title={t.title} fallback={P.console} />
        <div className="lui-body">
          <div className="s28">
            <div className="s28__gap-26" />
            <div className="lui-card s28-alone">
              <p className="s28-alone__title">{showMissing.title}</p>
              <p className="s28-alone__body">{showMissing.body}</p>
            </div>
          </div>
        </div>
        <TabBar active="ops" />
      </Phone>
    )
  }

  return (
    <Phone>
      <TopBar title={t.title} fallback={P.console} />
      <div className="lui-body">
        <div className="s28">
          <div className="s28__gap-14" />
          <p className="s28__title">{show.title}</p>
          <p className="s28__when">{show.when}</p>

          <div className="s28__gap-22" />
          {/* 지금 단계 — 이름만 크게 두지 않고 무엇이 열려 있는지까지 */}
          <div className="lui-card s28-now">
            <span className="s28-now__k">{t.now}</span>
            <span className="s28-now__v">{STAGES.find((s) => s.key === stage)?.label}</span>
            <span className="s28-now__what">{STAGES.find((s) => s.key === stage)?.what}</span>
            {sold > 0 && <span className="s28-now__sold">{t.sold(sold, total)}</span>}
          </div>
          {why !== '' && <p className="s28__why">{why}</p>}

          {/*
            단계를 옮기는 버튼만 있었습니다. 그래서 포스터가 뒤늦게 나오거나
            공연장이 바뀌거나 셋리스트가 정해져도 적어 둘 데가 없었습니다 —
            공연을 지우고 다시 만드는 수밖에 없었고, 예매가 들어온 공연에서는
            그마저 못 했습니다.

            적어 둔 공연(데모)에는 길을 두지 않습니다. 서버에 없는 id 라서
            눌러도 「그 공연이 없어요」 로 끝납니다.
          */}
          {mine && !locked && (
            <>
              <div className="s28__gap-14" />
              <button
                type="button"
                className="lui-card s28-edit"
                onClick={() => navigate(P.showEdit(mine.id))}
              >
                <span className="s28-edit__main">
                  <span className="s28-edit__title">공연 정보 수정</span>
                  <span className="s28-edit__sub">
                    공연명 · 일시 · 공연장 · 포스터 · 가격 · 셋리스트
                  </span>
                </span>
                <Icon name="chevron-right" size={16} className="s28-edit__chev" />
              </button>
            </>
          )}

          <div className="s28__gap-26" />
          <SectionHeader title="공연 상태" />
          {/*
            사다리 — 지난 칸·지금 칸·앞으로 올 칸.

            여섯 칸마다 설명을 다 적고 있었습니다. 위 「지금」 카드가 지금
            단계의 설명을 이미 적고 있으니 같은 말이 두 번이고, 나머지 다섯
            줄은 아직 오지도 않은 단계의 설명이라 읽을 까닭이 없었습니다.
            열두 줄이 벽처럼 쌓여서 정작 눌러야 할 버튼이 그 아래로 밀렸습니다.

            이제 앞으로 올 칸은 이름만 둡니다. 지금 어디쯤인지는 점과 굵기로
            보이고, 지금 단계가 무슨 뜻인지는 위 카드가 말합니다.
          */}
          <div className="lui-card s28__ladder">
            {STAGES.map((s, i) => {
              const at = STAGES.findIndex((x) => x.key === stage)
              const state = i < at ? 'past' : i === at ? 'on' : 'next'
              return (
                <div key={s.key} className={`s28-step s28-step--${state}`}>
                  <span className="s28-step__dot" aria-hidden />
                  <span className="s28-step__main">
                    <span className="s28-step__label">{s.label}</span>
                  </span>
                </div>
              )
            })}
          </div>

          {/* 날짜가 정한 단계에서는 바꿀 것이 없습니다 — 버튼 대신 까닭 */}
          {locked && (
            <>
              <div className="s28__gap-22" />
              <p className="s28__locked">{stage === 'today' ? t.lockedToday : t.lockedDone}</p>
              <div className="s28__gap-14" />
              {/* 공연 날 운영진이 제일 먼저 할 일은 입구에서 사람을 들이는 것입니다.
                  QR 읽는 화면이 마이 > 운영 안에만 있어서, 공연을 보고 있다가
                  거기까지 돌아 나가야 했습니다 */}
              {stage === 'today' && (
                <>
                  <Button block onClick={() => navigate(P.entry)}>
                    입장 관리 · QR 스캔
                  </Button>
                  <div className="s28__gap-12" />
                </>
              )}
              <Button
                variant="ghost"
                block
                onClick={() => navigate(stage === 'today' ? P.run(show.id) : P.settlement)}
              >
                {stage === 'today' ? '공연 당일 화면' : '정산 보기'}
              </Button>
            </>
          )}

          {!locked && (stage === 'draft' || stage === 'gathering') && (
            <>
              <div className="s28__gap-26" />
              <SectionHeader title={t.need} aside={ready ? '준비 완료' : '입력할 항목 있음'} />
              <div className="lui-card s28__need">
                {need.map((n) => (
                  /* 빠진 것을 짚었으면 그 자리에서 메울 수 있어야 합니다 —
                     「계좌를 등록해야 합니다」 라고만 적고 길을 안 두면
                     마이까지 돌아가서 찾아야 합니다 */
                  <button
                    key={n.k}
                    type="button"
                    className={`s28-need${n.ok ? ' s28-need--ok' : ''}`}
                    disabled={n.ok}
                    // 계좌는 계좌 화면, 나머지(날짜 · 공연장 · 포스터)는 공연 정보 수정에서 채웁니다
                    onClick={() => navigate(n.k === '입금 계좌' || !show ? P.bankAccount : P.showEdit(show.id))}
                  >
                    {/* 빠진 것에는 아이콘 대신 빈 동그라미 — 체크 아이콘을
                        회색으로 쓰면 「됐다」 와 구분이 안 됩니다 */}
                    {n.ok ? (
                      <Icon name="check" size={16} className="s28-need__icon" />
                    ) : (
                      <span className="s28-need__todo" aria-hidden />
                    )}
                    <span className="s28-need__main">
                      <span className="s28-need__k">{n.k}</span>
                      {!n.ok && <span className="s28-need__how">{n.how}</span>}
                    </span>
                    {!n.ok && <Icon name="chevron-right" size={16} className="s28-need__chev" />}
                  </button>
                ))}
              </div>
              <div className="s28__gap-12" />
              <p className="s28__note">{t.needNote}</p>
            </>
          )}

          {/* 예매가 열린 뒤에는 **누가 예매했는지**가 제일 궁금합니다.
              서버에는 예매자가 쌓이는데 그걸 보는 길이 없었습니다 */}
          {stage !== 'draft' && stage !== 'gathering' && (
            <>
              <div className="s28__gap-22" />
              <Button variant="ghost" block onClick={() => navigate(P.showGuests(show.id))}>
                예매자 보기
              </Button>
              {/* 공연 날이 되기 전에도 어디서 입장을 받는지는 보여야 합니다.
                  당일에는 위에 큰 버튼으로 따로 있습니다 */}
              {stage !== 'today' && stage !== 'settling' && (
                <>
                  <div className="s28__gap-12" />
                  <Button variant="ghost" block onClick={() => navigate(P.entry)}>
                    입장 관리 · 공연 날 QR 스캔
                  </Button>
                </>
              )}
            </>
          )}

          {/* 이 공연에 서는 부원. 고른 사람은 셋리스트와 시간·공연장을
              보고, 예매자 명단과 입금 확인은 운영진 자리에 그대로 둡니다 —
              공연 하나에 서려고 운영진이 되면 그 권한이 공연 뒤에도 남습니다 */}
          <div className="s28__gap-12" />
          <Button variant="ghost" block onClick={() => navigate(P.showCrew(show.id))}>
            공연진 정하기
          </Button>

          {/* 무엇을 파는지와 앵콜 곡 투표. 투표는 공연 중에 여기서 켜고 끕니다 */}
          <div className="s28__gap-12" />
          <Button variant="ghost" block onClick={() => navigate(P.showExtras(show.id))}>
            굿즈 · 음료 · 앵콜 투표
          </Button>

          {/* 예매 중일 때만 되돌리는 길을 둡니다. 초안으로 내리는 건
              둘러보기에서 공연이 사라지는 일이라 조용히 두면 안 됩니다 */}
          {!locked && stage === 'gathering' && (
            <>
              <div className="s28__gap-22" />
              <button type="button" className="s28__back" onClick={() => setAsk('back')}>
                {t.back}
              </button>
            </>
          )}

          {/*
            내리기.

            고치는 길이 여기에도 있었습니다. 위 「공연 정보 수정」 와
            같은 곳으로 가는데 이름과 설명이 달라서(「공연 고치기 — 공연명 ·
            일시 · 공연장 · 포스터」 대 「공연 정보 수정 — 포스터 · 공연장 ·
            가격 · 셋리스트」), 어느 쪽을 눌러야 가격을 고치는지 알 수가
            없었습니다. 실은 둘 다 같은 화면이고 거기서 다 고칩니다.
            위에 하나만 둡니다.

            내리는 길은 여기 둡니다 — 되돌릴 수 없는 일은 눌러야 하는 것
            옆에 있으면 안 됩니다.
          */}
          {mine && (
            <>
              <div className="s28__gap-26" />
              <SectionHeader title="이 공연" />
              {/* 위의 「공연 정보 수정」 줄과 같은 모양입니다 — 없는 클래스를 써서
                  제목과 설명이 한 글씨였고 화살표가 글 옆에 붙어 있었습니다 */}
              <button type="button" className="lui-card s28-edit s28-edit--danger" onClick={() => setAsk('remove')}>
                <span className="s28-edit__main">
                  <span className="s28-edit__title">공연 삭제</span>
                  <span className="s28-edit__sub">포스터와 방명록도 함께 삭제됩니다</span>
                </span>
                <Icon name="chevron-right" size={16} className="s28-edit__chev" />
              </button>
            </>
          )}

          <div className="s28__gap-26" />
        </div>
      </div>

      {/* 규칙 1 — 이 화면의 기본 버튼은 하나. 열거나, 닫거나 */}
      {!locked && (
        <div className="lui-bottombar s28__bottom">
          {stage === 'selling' ? (
            /* 열었으면 다음에 할 일은 알리는 것입니다 — 열어 두고 아무도 모르면 안 팝니다 */
            <div className="s28__pair">
              <Button onClick={() => setShare(true)}>공유하기</Button>
              {/* 마감은 되돌리기 번거로운 동작입니다 — 기본 버튼 옆에 같은 무게로 두지 않고 ⋯ 안에 둡니다 */}
              <MoreMenu
                className="s28__more"
                items={[{ label: t.close, danger: true, onSelect: () => setAsk('close') }]}
              />
            </div>
          ) : (
            <Button block disabled={!ready} onClick={() => setAsk('open')}>
              {stage === 'closed' ? t.reopen : t.open}
            </Button>
          )}
        </div>
      )}

      <ShareShowSheet
        showId={show.id}
        show={remote.state === 'found' ? remote.show : mine}
        open={share}
        onClose={() => setShare(false)}
      />

      <Sheet
        open={ask !== null}
        title={
          ask === 'open'
            ? t.openAsk
            : ask === 'close'
              ? t.closeAsk
              : ask === 'remove'
                ? '이 공연을 삭제할까요?'
                : t.backAsk
        }
        onClose={close}
      >
        <p className="lui-menu__note">
          {ask === 'open'
            ? t.openBody
            : ask === 'close'
              ? t.closeBody
              : ask === 'remove'
                ? '포스터와 방명록도 함께 삭제되며 되돌릴 수 없습니다. 예매가 있는 공연은 삭제할 수 없습니다.'
                : t.backBody}
        </p>
        {removeFail && <p className="s28__removefail">{removeFail}</p>}
        <div className="s28__pair">
          <Button variant="ghost" onClick={close}>
            그대로 두기
          </Button>
          {ask === 'open' && (
            <Button disabled={moving} onClick={() => void go('selling')}>
              {moving ? '바꾸는 중' : t.open}
            </Button>
          )}
          {ask === 'close' && (
            <Button variant="danger" disabled={moving} onClick={() => void go('closed')}>
              {moving ? '바꾸는 중' : t.close}
            </Button>
          )}
          {ask === 'back' && (
            <Button variant="danger" disabled={sold > 0 || moving} onClick={() => void go('draft')}>
              {moving ? '바꾸는 중' : '되돌리기'}
            </Button>
          )}
          {ask === 'remove' &&
            (removeFail ? (
              /* 막힌 자리에서 대신 할 일을 그 자리에 둡니다 */
              <Button
                variant="danger"
                disabled={locked}
                onClick={() => {
                  close()
                  setAsk('close')
                }}
              >
                마감으로 바꾸기
              </Button>
            ) : (
              <Button variant="danger" disabled={removing} onClick={remove}>
                {removing ? '삭제하는 중…' : '삭제'}
              </Button>
            ))}
        </div>
      </Sheet>
      {/* 운영 화면의 집은 운영 탭입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S28ShowStage
