import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { showWhen } from '../calendar.ts'
import { useMyShows } from '../shows/myShows.ts'
import { useIsDemoClub } from '../clubs/owner.ts'
import {
  dayErrorText,
  useDayApplications,
  useOpenDays,
  type OpenDayRow,
} from '../venues/days.ts'
import { openDays as demoDays, openDaysCopy as t, clubConsole } from '../../mocks/bandyLight.ts'
import './S30OpenDays.css'

/**
 * S30 공연장 찾기 — 공연장이 비워 둔 날.
 *
 * 사업 모델의 절반인데 화면이 없었습니다. 공연장이 날을 올리는 쪽(L3)만
 * 있고 **그 날을 보는 쪽**이 없어서, 올려 둔 날은 아무도 못 봤습니다.
 * 공연 만들기에서 「라디오가가 · 밴디 연결」 을 고르게 해 놓고 정작 어떤
 * 자리가 비어 있는지 볼 데가 없었습니다.
 *
 * 동아리가 고르는 기준은 셋입니다 — **언제 · 몇 명 들어가나 · 얼마를
 * 떼 가나.** 대관료가 아니라 티켓 매출의 비율이라, 그 숫자가 곧 정산입니다.
 *
 * **그 다음에도 반쪽이었습니다.** 여기 섰던 날 다섯 개는 적어 둔 값이고,
 * 「지원하기」 는 기기 안에만 남았습니다. 공연장이 올린 날은 여기 오지
 * 않았고 우리가 보낸 지원도 공연장에 닿지 않았습니다. 지금은 양쪽이
 * 같은 서버를 봅니다 (`venues/days.ts`).
 */

/** 적어 둔 날을 서버에서 온 날과 같은 모양으로 — 데모에서만 씁니다 */
function asRow(day: (typeof demoDays)[number]): OpenDayRow {
  return {
    id: day.id,
    venueId: '',
    venue: day.venue,
    region: day.region,
    at: day.at,
    atMs: 0,
    cap: day.cap,
    cut: day.cut,
    gear: day.gear,
    note: '',
    open: true,
    appliedCount: 0,
    acceptedCount: 0,
  }
}

const STATUS_LABEL = {
  pending: '기다리는 중',
  accepted: '수락됐습니다',
  rejected: '거절됐습니다',
} as const

const S30OpenDays = () => {
  const navigate = useNavigate()
  const { days, state } = useOpenDays()
  const { mine, appliedTo, applicationFor, apply, withdraw, busy, canSend, state: mineState } =
    useDayApplications()
  const made = useMyShows()
  const demo = useIsDemoClub()
  const [ask, setAsk] = useState<OpenDayRow | null>(null)
  /** 거둬들일 지원 — 지원한 날의 id */
  const [taking, setTaking] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  /** 지원할 때 고를 수 있는 우리 공연 */
  const shows = [
    ...made.map((s) => ({ id: s.id, title: s.title })),
    ...(demo ? clubConsole.upcoming.map((s) => ({ id: s.id, title: s.title })) : []),
  ]
  const [pick, setPick] = useState<string | null>(null)

  /**
   * 적어 둔 날은 **진짜가 하나도 없을 때만** 섭니다. 없는 날을 잡으려
   * 들 수 있어 데모에서만 서고, 눌러도 서버에 없으니 지원은 막습니다.
   */
  const showDemo = demo && state === 'ready' && days.length === 0
  const rows = showDemo ? demoDays.map(asRow) : days

  const close = () => {
    setAsk(null)
    setPick(null)
  }

  return (
    <Phone>
      <TopBar title={t.title} />
      <div className="lui-body">
        <div className="s30">
          <div className="s30__gap-14" />
          <p className="s30__lead">{t.lead}</p>

          {/* 보낸 것을 다시 볼 자리 — 어디에 보냈는지 모르면 또 보냅니다 */}
          {mine.length > 0 && (
            <>
              <div className="s30__gap-18" />
              <SectionHeader title={t.sentTitle} aside={`${mine.length}건`} />
              <div className="lui-card s30__sent">
                {mine.map((a) => (
                  <div key={a.dayId} className="s30-sent">
                    <span className="s30-sent__main">
                      <span className="s30-sent__where">
                        {a.venue ? `${a.venue} · ${showWhen(a.at)}` : showWhen(a.at) || a.dayId}
                      </span>
                      <span className="s30-sent__what">
                        {a.showTitle} · {STATUS_LABEL[a.status]}
                      </span>
                    </span>
                    {/* 되돌리는 길이 없었습니다 — 한 번 누르면 「지원함」 이
                        영원히 박혀서, 날짜가 바뀌어도 그 날에는 다시 지원할
                        수 없었습니다 */}
                    <button
                      type="button"
                      className="s30-sent__take"
                      onClick={() => setTaking(a.dayId)}
                    >
                      지원 취소
                    </button>
                  </div>
                ))}
              </div>
              <div className="s30__gap-12" />
              <p className="s30__note">{t.sent}</p>
            </>
          )}

          <div className="s30__gap-18" />
          {state === 'loading' ? (
            <div className="lui-card s30-empty">
              <p className="s30-empty__body">비어 있는 날을 불러오는 중…</p>
            </div>
          ) : state !== 'ready' ? (
            /* 못 읽은 것을 「공개된 날이 없어요」 라고 하면 거짓말이 됩니다 */
            <div className="lui-card s30-empty">
              <p className="s30-empty__title">서버에 연결하지 못했습니다</p>
              <p className="s30-empty__body">
                올라온 날을 아직 불러오지 못했습니다. 잠시 뒤에 다시 들어와 주세요.
              </p>
            </div>
          ) : rows.length === 0 ? (
            <div className="lui-card s30-empty">
              <p className="s30-empty__title">{t.empty}</p>
              <p className="s30-empty__body">{t.emptyBody}</p>
            </div>
          ) : (
            <div className="s30__list">
              {rows.map((day) => {
                const done = appliedTo(day.id)
                const sent = applicationFor(day.id)
                return (
                  <div key={day.id} className="lui-card s30-day">
                    <div className="s30-day__head">
                      <span className="s30-day__when">{showWhen(day.at)}</span>
                      {showDemo && <span className="s30-day__been">보기용</span>}
                      {!showDemo && day.appliedCount > 0 && (
                        <span className="s30-day__been">{day.appliedCount}팀 지원</span>
                      )}
                    </div>
                    <p className="s30-day__venue">
                      {day.venue}
                      {day.region && <span className="s30-day__region"> · {day.region}</span>}
                    </p>

                    {/* 고르는 기준 셋을 한자리에 — 떼 가는 비율이 곧 정산입니다 */}
                    <div className="s30-day__facts">
                      <span className="s30-day__fact">
                        <span className="s30-day__k">들어가는 사람</span>
                        <span className="s30-day__v">{day.cap}명</span>
                      </span>
                      <span className="s30-day__fact">
                        <span className="s30-day__k">공연장 몫</span>
                        <span className="s30-day__v s30-day__v--accent">티켓 매출 {day.cut}%</span>
                      </span>
                    </div>
                    {day.gear && <p className="s30-day__gear">{day.gear}</p>}

                    {showDemo ? (
                      <p className="s30-day__gear">
                        예시로 넣어 둔 날입니다. 공연장이 날을 등록하면 이 화면에 표시됩니다.
                      </p>
                    ) : sent?.status === 'accepted' ? (
                      <p className="s30-day__gear">수락됐습니다 · 이 날 공연합니다</p>
                    ) : (
                      <>
                        {/* 「지원함」 이 눌리지 않는 회색 글자였습니다. 그 자리가
                            거두는 자리이기도 해야 합니다 */}
                        <Button
                          variant={done ? 'ghost' : 'primary'}
                          disabled={busy === day.id}
                          className="s30-day__btn"
                          onClick={() => (done ? setTaking(day.id) : setAsk(day))}
                        >
                          {done ? '지원함 · 취소하기' : t.apply}
                        </Button>
                        {sent?.status === 'rejected' && (
                          <p className="s30-day__gear">
                            거절됐습니다. 다른 공연으로 다시 지원할 수 있습니다.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {failed && <p className="s30__failed">{failed}</p>}
          {!canSend && mineState === 'ready' && (
            <>
              <div className="s30__gap-12" />
              <p className="s30__note">
                지원은 동아리 운영진이 보냅니다. 부원이면 운영진에게 요청해 주세요.
              </p>
            </>
          )}

          <div className="s30__gap-18" />
          <p className="s30__note">{t.note}</p>
        </div>
      </div>

      <Sheet open={ask !== null} title={ask ? t.applyAsk(ask.venue) : ''} onClose={close}>
        {shows.length === 0 ? (
          <>
            {/* 「공연을 만들어 주세요」 라고만 하면 또 길이 없는 말이 됩니다 */}
            <p className="lui-menu__note">{t.noShowBody}</p>
            <div className="s30__pair">
              <Button variant="ghost" onClick={close}>
                닫기
              </Button>
              <Button onClick={() => navigate(P.showNew)}>{t.noShowCta}</Button>
            </div>
          </>
        ) : (
          <>
            <p className="lui-menu__note">{t.pick}</p>
            <div className="s30__picks">
              {shows.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`s30-pick${pick === s.id ? ' s30-pick--on' : ''}`}
                  onClick={() => setPick(s.id)}
                  aria-pressed={pick === s.id}
                >
                  <span className="s30-pick__title">{s.title}</span>
                  <span className="s30-pick__dot" aria-hidden />
                </button>
              ))}
            </div>
            <div className="s30__pair">
              <Button variant="ghost" onClick={close}>
                그대로 두기
              </Button>
              <Button
                disabled={pick === null || busy !== null}
                onClick={async () => {
                  if (!ask || !pick) return
                  setFailed(null)
                  const chosen = shows.find((s) => s.id === pick)
                  const result = await apply(ask.id, {
                    id: chosen?.id,
                    title: chosen?.title ?? '',
                  })
                  if (result.ok) close()
                  else setFailed(dayErrorText(result.reason))
                }}
              >
                {t.apply}
              </Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={taking !== null} title="보낸 지원을 취소할까요?" onClose={() => setTaking(null)}>
        <p className="lui-menu__note">
          공연장 쪽 목록에서도 빠집니다. 같은 날로 다시 지원할 수 있습니다.
        </p>
        <div className="s30__pair">
          <Button variant="ghost" onClick={() => setTaking(null)}>
            그대로 두기
          </Button>
          <Button
            variant="danger"
            disabled={busy !== null}
            onClick={async () => {
              if (!taking) return
              setFailed(null)
              const result = await withdraw(taking)
              if (result.ok) setTaking(null)
              else setFailed(dayErrorText(result.reason))
            }}
          >
            지원 취소
          </Button>
        </div>
      </Sheet>
      <TabBar active="ops" />
    </Phone>
  )
}

export default S30OpenDays
