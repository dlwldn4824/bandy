import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { showWhen } from '../calendar.ts'
import { subjectParticle } from '../korean.ts'
import { venueBoard as v } from '../../mocks/bandyLight.ts'
import { useMembership } from '../auth/membership.ts'
import { freshVenue, useIsDemoVenue } from '../clubs/owner.ts'
import { dayErrorText, useVenueDays, type ApplicationRow, type OpenDayRow } from '../venues/days.ts'
import './L3Venue.css'

/**
 * L3 공연장 · 팀 찾기 — Figma 175:2
 *
 * 도트 캘린더의 점은 날짜마다 바뀌는 데이터라 Figma 의 원 벡터 대신 CSS 원으로 그립니다.
 * 색·크기(10px, 채움 #E0443F / 빈 #E8E9EC)는 Figma 값 그대로입니다.
 *
 * **날을 올리는 길이 없었습니다.** 맨 아래 「비어 있는 날 공개하기」 는 설명
 * 시트를 열고 끝났고, 「조건 수정」 도 그랬습니다. 공개한 날 하나와 지원한
 * 팀 셋은 적어 둔 값이라, 공연장이 무엇을 눌러도 동아리 쪽(S30)에는 아무것도
 * 가지 않았습니다 — 밴디의 절반이 이 길인데요. 지금은 서버에 올립니다
 * (`venues/days.ts`, `server/lib/venueDaysApi.js`).
 *
 * 적어 둔 날과 지원 팀은 **진짜가 없을 때만** 섭니다. 데모로 보여 주는
 * 자리라 화면이 비어 있으면 아무것도 설명하지 못하고, 올린 날이 생기면
 * 그게 먼저여야 합니다.
 */

/** 공개 시트가 들고 있는 값 — 비어 있으면 새로 올리는 것입니다 */
interface DayDraft {
  dayId?: string
  at: string
  cap: string
  cut: string
  gear: string
  region: string
}

const emptyDraft: DayDraft = { at: '', cap: '', cut: '20', gear: '', region: '' }

function draftOf(day: OpenDayRow): DayDraft {
  return {
    dayId: day.id,
    at: day.at,
    cap: day.cap ? String(day.cap) : '',
    cut: String(day.cut),
    gear: day.gear,
    region: day.region,
  }
}

const L3Venue = () => {
  const navigate = useNavigate()
  const appsRef = useRef<HTMLDivElement>(null)
  const [weekIndex, setWeekIndex] = useState(1)
  const [note, setNote] = useState<{ title: string; text: string } | null>(null)

  /**
   * 적어 둔 일정·지원 팀은 **라디오가가 것**입니다. 「몽향」 으로 등록하고
   * 들어오면 머리에 라디오가가가 떴고, 이름만 바꾸면 남의 일정에 내 이름이
   * 붙는 더 이상한 상태가 됩니다 (clubs/owner.ts).
   */
  const { membership } = useMembership()
  const demo = useIsDemoVenue()
  const name = membership?.kind === 'venue' ? membership.clubName : v.name

  const { days, applications, state, busy, isVenue, save, setOpen, remove, respond } =
    useVenueDays()
  /** 공개 시트 — null 이면 닫혀 있습니다 */
  const [draft, setDraft] = useState<DayDraft | null>(null)
  const [removing, setRemoving] = useState<OpenDayRow | null>(null)
  const [deciding, setDeciding] = useState<{ a: ApplicationRow; accept: boolean } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  const week = v.weeks[weekIndex]
  /** 결정되지 않은 것이 먼저 — 할 일이 위에 있어야 합니다 */
  const inbox = [...applications].sort((a, b) =>
    a.status === b.status ? 0 : a.status === 'pending' ? -1 : 1,
  )
  const showDemoApps = demo && applications.length === 0
  const canSave =
    draft !== null && draft.at.trim().length >= 16 && Number(draft.cap) > 0

  const run = async (work: () => Promise<{ ok: boolean; reason?: string }>) => {
    setFailed(null)
    const result = await work()
    if (!result.ok) setFailed(dayErrorText(result.reason))
    return result.ok
  }

  return (
    <Phone>
      <div className="lui-body">
        <div className="l3">
          <div className="l3__head">
            <h1 className="l3__name">{name}</h1>
            {/* 공연장 모드에서 빠져나가는 유일한 길 — 그냥 라벨이면 갇힙니다 */}
            <button
              type="button"
              className="lui-pill lui-pill--soft l3__mode"
              onClick={() => navigate(P.home)}
            >
              {v.mode}
            </button>
          </div>

          {demo && (
            <>
              <p className="l3__lead">
                3월에 비어 있는 날이 <strong>{v.emptyDays}일</strong> 남았어요
              </p>

              <div className="l3__gap-18" />

              <div className="lui-card l3__cal">
                <div className="l3__cal-top">
                  <div className="l3__cal-nav">
                    <button
                      type="button"
                      className="l3__cal-arrow"
                      aria-label="이전 주"
                      disabled={weekIndex === 0}
                      onClick={() => setWeekIndex((i) => Math.max(0, i - 1))}
                    >
                      <Icon name="chevron-left" size={16} />
                    </button>
                    <span className="l3__cal-label">{week.label}</span>
                    <button
                      type="button"
                      className="l3__cal-arrow"
                      aria-label="다음 주"
                      disabled={weekIndex === v.weeks.length - 1}
                      onClick={() => setWeekIndex((i) => Math.min(v.weeks.length - 1, i + 1))}
                    >
                      <Icon name="chevron-right" size={16} />
                    </button>
                  </div>
                  <span className="lui-pill">{week.badge}</span>
                </div>

                <div className="l3__grid">
                  <div className="l3__rows">
                    <div className="l3__rows-spacer" />
                    {v.calendar.rows.map((row) => (
                      <span key={row} className="l3__rowlabel">
                        {row}
                      </span>
                    ))}
                  </div>
                  {week.days.map((day) => (
                    <div key={day.date} className={`l3__day${day.accent ? ' l3__day--accent' : ''}`}>
                      <span className="l3__day-head">
                        <span className="l3__dow">{day.dow}</span>
                        <span className="l3__date">{day.date}</span>
                      </span>
                      {day.cells.map((on, i) => (
                        <span key={i} className={`l3__cell${on ? ' l3__cell--on' : ''}`}>
                          <span />
                        </span>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="l3__legend">
                  <span className="l3__legend-item">
                    <span className="l3__legend-dot" />
                    {v.calendar.legend[0]}
                  </span>
                  <span className="l3__legend-item">
                    <span className="l3__legend-dot l3__legend-dot--off" />
                    {v.calendar.legend[1]}
                  </span>
                  <span className="l3__legend-note">{week.note}</span>
                </div>
              </div>
            </>
          )}

          <div className="l3__gap-28" />
          <SectionHeader
            title="공개한 날"
            aside={days.length > 0 ? '날 공개하기' : undefined}
            onAside={days.length > 0 ? () => setDraft({ ...emptyDraft }) : undefined}
          />

          {!isVenue ? (
            <div className="lui-card l3-empty">
              <p className="l3-empty__title">공연장으로 등록해야 날을 올릴 수 있어요</p>
              <p className="l3-empty__body">
                마이에서 공연장을 등록하면 비어 있는 날을 공개하고, 지원한 팀을 받을 수 있습니다.
              </p>
              <Button variant="ghost" onClick={() => navigate(P.me)}>
                마이로 가기
              </Button>
            </div>
          ) : state === 'loading' ? (
            <div className="lui-card l3-empty">
              <p className="l3-empty__body">올린 날을 받아오는 중…</p>
            </div>
          ) : state !== 'ready' ? (
            <div className="lui-card l3-empty">
              <p className="l3-empty__title">지금은 서버에 닿지 않아요</p>
              <p className="l3-empty__body">
                올린 날이 없다는 뜻이 아닙니다. 잠시 뒤에 다시 들어와 주세요.
              </p>
            </div>
          ) : days.length === 0 ? (
            <div className="lui-card l3-empty">
              <p className="l3-empty__title">{freshVenue.title}</p>
              <p className="l3-empty__body">{freshVenue.body}</p>
              <Button onClick={() => setDraft({ ...emptyDraft })}>날 공개하기</Button>
            </div>
          ) : (
            <div className="l3__apps">
              {days.map((day) => (
                <div key={day.id} className="lui-card l3__open">
                  <div className="l3__open-top">
                    <span className="l3__open-date">{showWhen(day.at)}</span>
                    <span className={`lui-pill${day.open ? '' : ' lui-pill--soft'}`}>
                      {day.open ? '공개 중' : '내려감'}
                    </span>
                  </div>
                  <div className="l3__box">
                    <div className="l3__box-row">
                      <span className="l3__box-k">들어가는 사람</span>
                      <span className="l3__box-v">{day.cap}명</span>
                    </div>
                    <div className="l3__box-row">
                      <span className="l3__box-k">공연장 몫</span>
                      <span className="l3__box-v l3__box-v--accent">티켓 매출 {day.cut}%</span>
                    </div>
                    {day.gear && (
                      <div className="l3__box-row">
                        <span className="l3__box-k">장비</span>
                        <span className="l3__box-v">{day.gear}</span>
                      </div>
                    )}
                    <div className="l3__box-row">
                      <span className="l3__box-k">들어온 지원</span>
                      <span className="l3__box-v">{day.appliedCount}팀</span>
                    </div>
                  </div>
                  <div className="l3__pair">
                    <Button variant="ghost" onClick={() => setDraft(draftOf(day))}>
                      조건 수정
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy === day.id}
                      onClick={() => void run(() => setOpen(day.id, !day.open))}
                    >
                      {day.open ? '공개 내리기' : '다시 공개'}
                    </Button>
                  </div>
                  {/* 지우는 길이 없으면 잘못 적은 날이 영원히 남습니다 */}
                  <button
                    type="button"
                    className="l3-app__reject"
                    onClick={() => setRemoving(day)}
                  >
                    이 날 지우기
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="l3__gap-28" />
          <div ref={appsRef} />
          <SectionHeader
            title="들어온 지원"
            aside={`${showDemoApps ? v.applicants.length : inbox.length}팀`}
          />

          <div className="l3__apps">
            {isVenue && !showDemoApps && inbox.length === 0 && (
              <div className="lui-card l3-empty">
                <p className="l3-empty__title">아직 들어온 지원이 없어요</p>
                <p className="l3-empty__body">
                  공개한 날은 동아리의 「공연장 찾기」 에 뜹니다. 지원이 들어오면 여기에서 받습니다.
                </p>
              </div>
            )}

            {inbox.map((a) => (
              <div key={a.id} className="lui-card l3-app">
                <div className="l3-app__head">
                  <span className="l3-app__avatar">{a.clubName.slice(0, 1)}</span>
                  <span className="l3-app__who">
                    <span className="l3-app__name">{a.clubName}</span>
                    <span className="l3-app__sub">
                      {[a.university, showWhen(a.at)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="lui-row__chev"
                    onClick={() => navigate(P.club(a.clubId))}
                    aria-label={`${a.clubName} 자세히`}
                  >
                    <Icon name="chevron-right" size={18} />
                  </button>
                </div>

                <div className="l3__box">
                  <div className="l3__box-row">
                    <span className="l3__box-k">서려는 공연</span>
                    <span className="l3__box-v">{a.showTitle}</span>
                  </div>
                  {a.message && (
                    <div className="l3__box-row">
                      <span className="l3__box-k">보낸 말</span>
                      <span className="l3__box-v">{a.message}</span>
                    </div>
                  )}
                </div>

                {a.status === 'accepted' ? (
                  <p className="l3-app__done">
                    수락했습니다 · 동아리 쪽 「보낸 지원」 에 수락으로 보입니다
                  </p>
                ) : a.status === 'rejected' ? (
                  <p className="l3-app__status">거절했습니다</p>
                ) : (
                  <>
                    <div className="l3__pair">
                      <Button
                        disabled={busy === a.id}
                        onClick={() => setDeciding({ a, accept: true })}
                      >
                        수락
                      </Button>
                      <Button variant="ghost" onClick={() => navigate(P.club(a.clubId))}>
                        동아리 보기
                      </Button>
                    </div>
                    <button
                      type="button"
                      className="l3-app__reject"
                      onClick={() => setDeciding({ a, accept: false })}
                    >
                      거절하기
                    </button>
                  </>
                )}
              </div>
            ))}

            {/* 적어 둔 지원 팀 — 진짜가 하나도 없을 때만. 데모로 보여 주는
                자리이고, 눌러도 아무 데도 가지 않으니 그렇다고 적습니다. */}
            {showDemoApps &&
              v.applicants.map((app) => (
                <div key={app.id} className="lui-card l3-app">
                  <div className="l3-app__head">
                    <span className="l3-app__avatar">{app.initial}</span>
                    <span className="l3-app__who">
                      <span className="l3-app__name">{app.name}</span>
                      <span className="l3-app__sub">{app.sub}</span>
                    </span>
                    <span className="lui-pill lui-pill--soft">보기용</span>
                  </div>
                  <div className="l3__box">
                    {app.stats.map((s) => (
                      <div key={s.k} className="l3__box-row">
                        <span className="l3__box-k">{s.k}</span>
                        <span
                          className={`l3__box-v${'accent' in s && s.accent ? ' l3__box-v--accent' : ''}`}
                        >
                          {s.v}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="l3-app__status">
                    적어 둔 지원입니다. 공개한 날에 진짜 지원이 들어오면 이 자리에 섭니다.
                  </p>
                </div>
              ))}
          </div>

          {failed && <p className="l3__failed">{failed}</p>}

          <div className="l3__gap-18" />
          <div className="lui-card l3__bulk">
            <ListRow
              avatar={<Icon name="plus" size={16} />}
              title="비어 있는 날 공개하기"
              sub="날짜와 조건을 적으면 동아리의 「공연장 찾기」 에 바로 뜹니다"
              chevron
              onClick={() =>
                isVenue
                  ? setDraft({ ...emptyDraft })
                  : setNote({
                      title: '공연장 등록이 먼저예요',
                      text: '마이에서 공연장을 등록하면 비어 있는 날을 공개할 수 있습니다. 등록은 이름만 적으면 끝납니다.',
                    })
              }
            />
          </div>
        </div>
      </div>

      {/* 날 공개하기 · 조건 수정 — 같은 시트입니다 */}
      <Sheet
        open={draft !== null}
        title={draft?.dayId ? '조건 수정' : '비어 있는 날 공개하기'}
        onClose={() => setDraft(null)}
      >
        <p className="lui-menu__note">
          동아리가 고르는 기준은 셋입니다 — 언제, 몇 명 들어가나, 얼마를 떼 가나. 대관료가 아니라
          티켓 매출의 비율이라, 그 숫자가 곧 정산입니다.
        </p>
        <div className="l3-form">
          <label className="l3-form__row">
            <span className="l3-form__label">날짜와 시각</span>
            <input
              className="lui-input l3-form__input"
              type="datetime-local"
              value={draft?.at ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, at: e.target.value } : d))}
            />
          </label>
          <label className="l3-form__row">
            <span className="l3-form__label">들어가는 사람</span>
            <span className="l3-form__field">
              <input
                className="lui-input l3-form__input"
                type="number"
                min={1}
                max={100000}
                value={draft?.cap ?? ''}
                onChange={(e) => setDraft((d) => (d ? { ...d, cap: e.target.value } : d))}
              />
              <span className="l3-form__unit">명</span>
            </span>
          </label>
          <label className="l3-form__row">
            <span className="l3-form__label">공연장 몫</span>
            <span className="l3-form__field">
              <input
                className="lui-input l3-form__input"
                type="number"
                min={0}
                max={100}
                value={draft?.cut ?? ''}
                onChange={(e) => setDraft((d) => (d ? { ...d, cut: e.target.value } : d))}
              />
              <span className="l3-form__unit">% (티켓 매출)</span>
            </span>
          </label>
          <label className="l3-form__row l3-form__row--wide">
            <span className="l3-form__label">어디인가</span>
            <input
              className="lui-input"
              placeholder="서울 노원"
              maxLength={40}
              value={draft?.region ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, region: e.target.value } : d))}
            />
          </label>
          <label className="l3-form__row l3-form__row--wide">
            <span className="l3-form__label">장비 한 줄</span>
            <input
              className="lui-input"
              placeholder="드럼·앰프 있음 · 음향 1명"
              maxLength={200}
              value={draft?.gear ?? ''}
              onChange={(e) => setDraft((d) => (d ? { ...d, gear: e.target.value } : d))}
            />
          </label>
        </div>
        <Button
          block
          disabled={!canSave || busy !== null}
          onClick={async () => {
            if (!draft) return
            const ok = await run(() =>
              save({
                dayId: draft.dayId,
                at: draft.at,
                cap: Number(draft.cap) || 0,
                cut: Number(draft.cut) || 0,
                gear: draft.gear.trim(),
                region: draft.region.trim(),
              }),
            )
            if (ok) setDraft(null)
          }}
        >
          {draft?.dayId ? '이대로 고치기' : '공개하기'}
        </Button>
      </Sheet>

      <Sheet open={removing !== null} title="이 날을 지울까요?" onClose={() => setRemoving(null)}>
        <p className="lui-menu__note">
          {removing ? showWhen(removing.at) : ''} 을 목록에서 지웁니다. 이 날에 들어온 지원
          {removing?.appliedCount ? ` ${removing.appliedCount}건도` : '도'} 같이 사라지고, 동아리
          쪽에서도 「기다리는 중」 이 없어집니다. 되돌릴 수 없습니다.
        </p>
        <div className="l3__pair">
          <Button variant="ghost" onClick={() => setRemoving(null)}>
            그대로 두기
          </Button>
          <Button
            variant="danger"
            disabled={busy !== null}
            onClick={async () => {
              if (!removing) return
              const ok = await run(() => remove(removing.id))
              if (ok) setRemoving(null)
            }}
          >
            지우기
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={deciding !== null}
        title={deciding?.accept ? '이 팀을 받을까요?' : '이 팀을 거절할까요?'}
        onClose={() => setDeciding(null)}
      >
        <p className="lui-menu__note">
          {deciding?.accept ? (
            <>
              {deciding.a.clubName}
              {subjectParticle(deciding.a.clubName)} {showWhen(deciding.a.at)} 에 섭니다. 그 동아리의
              「{deciding.a.showTitle}」 에 이 공연장 이름이 채워지고, 같은 날 남은 자리는 그대로
              열려 있습니다. 대관료 대신 티켓 매출에서 정산합니다.
            </>
          ) : (
            <>
              {deciding?.a.clubName} 의 지원을 거절합니다. 동아리 쪽 「보낸 지원」 에 거절로
              보이고, 그 동아리는 같은 날에 다시 지원할 수 있습니다.
            </>
          )}
        </p>
        <div className="l3__pair">
          <Button variant="ghost" onClick={() => setDeciding(null)}>
            그대로 두기
          </Button>
          <Button
            variant={deciding?.accept ? 'primary' : 'danger'}
            disabled={busy !== null}
            onClick={async () => {
              if (!deciding) return
              const ok = await run(() => respond(deciding.a.id, deciding.accept))
              if (ok) setDeciding(null)
            }}
          >
            {deciding?.accept ? '수락' : '거절하기'}
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!note} title={note?.title} onClose={() => setNote(null)}>
        <p className="lui-menu__note">{note?.text}</p>
        <Button block onClick={() => setNote(null)}>
          확인
        </Button>
      </Sheet>

      {/* 공연장 모드는 탭 구성이 다릅니다 (일정 · 지원 팀 · 정산 · 공연장 · 마이).
          갈 곳이 없는 탭은 눌리지 않는다는 걸 눈으로 알 수 있게 흐리게 둡니다. */}
      <nav className="lui-tabbar lui-tabbar--text">
        {v.tabs.map((tab) => {
          const on = tab.key === 'schedule'
          const soon = 'soon' in tab && tab.soon
          const go = () => {
            if (tab.key === 'apps') appsRef.current?.scrollIntoView({ behavior: 'smooth' })
            // 전에는 동아리 정산 화면으로 보냈습니다. 그 화면은 동아리 운영진
            // 게이트라 공연장은 「운영진만 할 수 있어요」 를 만났습니다 — 자기
            // 돈을 보러 갔는데요. 공연장은 대관료가 아니라 티켓 매출에서
            // 받아 계산이 달라서, 화면을 따로 만들었습니다 (S31).
            if (tab.key === 'settlement') navigate(P.venuePayout)
            if (tab.key === 'me') navigate(P.me)
          }
          return (
            <button
              key={tab.key}
              type="button"
              disabled={on || soon}
              aria-current={on ? 'page' : undefined}
              className={`lui-tabbar__item${on ? ' lui-tabbar__item--on' : ''}${
                soon ? ' lui-tabbar__item--soon' : ''
              }`}
              onClick={go}
            >
              <span className="lui-tabbar__label">{tab.label}</span>
            </button>
          )
        })}
      </nav>
    </Phone>
  )
}

export default L3Venue
