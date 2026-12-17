import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { showRun as r } from '../../mocks/bandyLight.ts'
import { buildTimeline, DEFAULT_OPTIONS, type TimelineOptions } from '../timeline.ts'
import { useShowNotices, sinceText } from '../shows/notices.ts'
import { getMembership } from '../auth/membership.ts'
import { DEMO } from '../demo.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import {
  RUN_SCHEDULE_MAX,
  RUN_TEAMS_MAX,
  parseSchedule,
  rowLength,
  runPlanFailMessage,
  saveRunPlan,
  scheduleText,
  type RunRow,
  type RunTeam,
} from '../shows/runPlan.ts'
import { showWhen } from '../calendar.ts'
import './S19Run.css'

/**
 * S19 공연 당일 운영 — 타임라인과 공지를 한자리에서.
 *
 * 주최 동아리와 참여 동아리가 할 수 있는 일이 다릅니다. 주최는 타임라인을
 * 짜고 공지를 올리고, 참여는 봅니다 — 대신 자기 팀 순서와 리허설 시각이
 * 눈에 띄게 표시됩니다.
 *
 * 타임라인은 손으로 칸을 채우는 대신 조건을 넣으면 계산합니다. 리허설 순서,
 * 셋 체인지, 쿨링타임, 지연 허용까지 한 번에 맞물려서 손으로 짜면 꼭 하나를
 * 빠뜨립니다. 계산 근거는 아래에 그대로 적어 둡니다 (timeline.ts).
 *
 * **어느 공연을 열어도 견본이 떴습니다.** 제목 · 날짜 · 라인업을 전부 적어
 * 둔 값(멜로딕 단독 공연, 네 팀)에서 읽어서, 다른 동아리의 다른 공연을
 * 열어도 그 공연이 그려졌습니다. 조건을 바꿔도 화면을 나가면 사라졌습니다.
 * 데모 밖에서는 주소의 공연을 서버에서 읽고, 서는 팀과 조건은 그 공연에
 * 저장합니다 (`shows/runPlan.ts`).
 */

const NUM: { key: keyof TimelineOptions; label: string; unit: string; hint?: string }[] = [
  { key: 'minutesPerSong', label: '곡 하나', unit: '분', hint: '멘트 포함' },
  { key: 'talkMinutes', label: '팀당 인사·멘트', unit: '분' },
  { key: 'changeMinutes', label: '무대 교체', unit: '분' },
  { key: 'rehearsalMinutes', label: '팀당 리허설', unit: '분', hint: '0 이면 리허설 없음' },
  { key: 'doorsBefore', label: '입장 시작', unit: '분 전' },
  { key: 'breakEvery', label: '쿨링타임 간격', unit: '팀마다', hint: '0 이면 쉬지 않음' },
  { key: 'breakMinutes', label: '쿨링타임', unit: '분' },
  { key: 'bufferPerTeam', label: '지연 허용', unit: '분/팀' },
]

const S19Run = () => {
  const navigate = useNavigate()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  const [params] = useSearchParams()
  const [opt, setOpt] = useState<TimelineOptions>(DEFAULT_OPTIONS)
  const [tune, setTune] = useState(false)
  const [writing, setWriting] = useState(false)
  const [draft, setDraft] = useState({ title: '', body: '' })

  /*
    공지는 서버에 남습니다 (shows/notices.ts). 전에는 올린 글이 이 화면의
    상태로만 남아서 새로 고치면 사라졌습니다.
  */
  const board = useShowNotices(showId)
  const [notice, setNotice] = useState<{
    id: string
    title: string
    body: string
    by: string
    at: string
    real: boolean
  } | null>(null)

  /*
    데모에서는 적어 둔 공연을, 그 밖에서는 주소의 공연을 봅니다.
    데모일 때는 서버에 묻지 않게 빈 id 를 넘깁니다.
  */
  const load = usePublicShow(DEMO ? '' : showId)
  const found = load.state === 'found' ? load : null
  const me = getMembership()

  /** 서버에 남아 있는 것 — 고치다 닫으면 여기로 되돌립니다 */
  const [saved, setSaved] = useState<{ teams: RunTeam[]; opt: TimelineOptions; rows: RunRow[] } | null>(null)
  const [teams, setTeams] = useState<RunTeam[]>([])
  /*
    직접 적은 시간표. 동아리가 실제로 들고 있는 것은 대관 시간에 맞춘
    시간표라, 곡 수로 계산한 시각과 맞지 않습니다. 적은 것이 있으면 계산
    대신 그대로 보여 줍니다. 고칠 때는 글 한 덩어리로 고칩니다 — 노션이나
    단톡의 시간표를 그대로 붙여 넣을 수 있게.
  */
  const [rows, setRows] = useState<RunRow[]>([])
  const [rowsText, setRowsText] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const foundShow = found?.show
  const foundPlan = found?.sale.runPlan
  useEffect(() => {
    if (!foundShow) return
    /*
      아직 안 짠 공연은 우리 팀 하나에서 시작합니다. 곡 수는 비워 둡니다 —
      아는 사람이 적어야 하는 값이라 대신 채우지 않습니다. 시작 시각은
      공연에 적힌 시각을 씁니다.
    */
    // 팀을 다 지우고 저장한 것은 안 짠 것과 같이 봅니다
    const planned =
      foundPlan && (foundPlan.teams.length > 0 || (foundPlan.schedule?.length ?? 0) > 0) ? foundPlan : null
    const first = {
      teams:
        planned && planned.teams.length > 0
          ? planned.teams
          : [{ name: foundShow.clubName, songs: 0, ours: true }],
      rows: planned?.schedule ?? [],
      opt: planned?.options ?? {
        ...DEFAULT_OPTIONS,
        startAt: foundShow.at.slice(11, 16) || DEFAULT_OPTIONS.startAt,
      },
    }
    setSaved(first)
    setTeams(first.teams)
    setOpt(first.opt)
    setRows(first.rows)
    setRowsText(scheduleText(first.rows))
  }, [foundShow, foundPlan])

  // 주최인지 참여인지는 라인업이 정합니다.
  // MOCK: 참여 쪽 화면을 보려면 ?as=guest — 데모에서만 봅니다.
  const asGuest = DEMO && params.get('as') === 'guest'
  const isHost = DEMO
    ? !asGuest && r.lineup.some((team) => team.id === r.myClubId && team.host)
    : !!foundShow && me?.role === 'manager' && me.clubId === foundShow.clubId
  const lineup = useMemo(
    () =>
      DEMO
        ? r.lineup
        : teams
            .filter((t) => t.name.trim())
            .map((t, i) => ({ id: `t${i}`, name: t.name.trim(), songs: t.songs, host: t.ours })),
    [teams],
  )
  // 참여 쪽 화면을 볼 때는 우리 팀도 참여 팀으로 바꿔 봐야 제대로 읽힙니다
  const myClubId = DEMO
    ? asGuest
      ? (r.lineup.find((team) => !team.host)?.id ?? r.myClubId)
      : r.myClubId
    : (lineup.find((t) => t.host)?.id ?? '')
  /** 곡 수가 다 적혀야 계산합니다 — 0곡인 팀을 세우면 지어낸 시각이 나옵니다 */
  const ready = lineup.length > 0 && lineup.every((t) => t.songs > 0)
  /** 직접 적은 시간표가 있으면 계산한 것 대신 그것을 보여 줍니다 */
  const fixed = !DEMO && rows.length > 0
  const result = useMemo(() => buildTimeline(lineup, opt), [lineup, opt])
  const title = DEMO ? r.title : (foundShow?.title ?? '')
  const when = DEMO
    ? r.when
    : foundShow
      ? [showWhen(foundShow.at), foundShow.venue].filter(Boolean).join(' · ')
      : ''

  const setTeam = (i: number, patch: Partial<RunTeam>) =>
    setTeams((list) => list.map((t, at) => (at === i ? { ...t, ...patch } : t)))

  /** 닫기 — 저장하지 않은 것은 버리고 서버에 있는 것으로 돌아갑니다 */
  const closeTune = () => {
    if (!DEMO && saved) {
      setTeams(saved.teams)
      setOpt(saved.opt)
      setRows(saved.rows)
      setRowsText(scheduleText(saved.rows))
    }
    setSaveError('')
    setTune(false)
  }

  const savePlan = async () => {
    if (!foundShow || saving) return
    // 시각을 못 읽은 줄을 조용히 버리면, 적은 사람은 저장된 줄 압니다
    const typed = parseSchedule(rowsText)
    if (typed.bad.length > 0) {
      setSaveError(`시각을 찾지 못한 줄이 있습니다: 「${typed.bad[0]}」. 줄마다 14:00 같은 시각을 입력해 주세요.`)
      return
    }
    if (typed.rows.length > RUN_SCHEDULE_MAX) {
      setSaveError(`시간표는 ${RUN_SCHEDULE_MAX}줄까지 입력할 수 있습니다.`)
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      const kept = await saveRunPlan(foundShow.clubId, foundShow.id, {
        teams: teams.filter((t) => t.name.trim()).map((t) => ({ ...t, name: t.name.trim() })),
        options: opt,
        schedule: typed.rows,
      })
      const keptRows = kept.schedule ?? []
      const keptTeams =
        kept.teams.length > 0 ? kept.teams : [{ name: foundShow.clubName, songs: 0, ours: true }]
      setSaved({ teams: keptTeams, opt: kept.options, rows: keptRows })
      setTeams(keptTeams)
      setOpt(kept.options)
      setRows(keptRows)
      setRowsText(scheduleText(keptRows))
      setTune(false)
    } catch (error) {
      setSaveError(runPlanFailMessage(error))
    } finally {
      setSaving(false)
    }
  }

  /*
    적어 둔 공지는 데모에서만 — 남의 공연 공지를 내 공연 당일에 띄우면
    안 됩니다.
  */
  const notices = [
    ...board.notices.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      by: n.by || '주최',
      at: sinceText(n.createdAt),
      pinned: n.pinned,
      real: true,
    })),
    ...(DEMO
      ? r.notices.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          by: n.by,
          at: n.at,
          pinned: 'pinned' in n ? n.pinned === true : false,
          real: false,
        }))
      : []),
  ]
  /*
    「공지 쓰기」 를 라인업(적어 둔 값)으로 가리면 진짜 주최도 못 씁니다.
    운영진이면 보이게 하고, 그 공연의 주최인지는 서버가 봅니다.
  */
  const canPost = isHost || (DEMO && me?.role === 'manager')

  const set = (key: keyof TimelineOptions, raw: string) => {
    const v = parseInt(raw, 10)
    setOpt((o) => ({ ...o, [key]: Number.isFinite(v) && v >= 0 ? v : 0 }))
  }

  const post = async () => {
    if (!draft.title.trim() || board.busy) return
    const done = await board.add(draft.title.trim(), draft.body.trim())
    if (!done) return
    setDraft({ title: '', body: '' })
    setWriting(false)
  }

  return (
    <Phone>
      <TopBar title="공연 당일" fallback={P.console} />
      <div className="lui-body">
        <div className="s19">
          {!DEMO && load.state === 'loading' && <p className="s19__empty">공연을 불러오고 있습니다.</p>}
          {!DEMO && load.state === 'missing' && (
            <>
              <p className="s19__show">그 공연을 찾지 못했습니다</p>
              <div className="s19__gap-6" />
              <p className="s19__when">지워졌거나 주소가 바뀐 공연입니다.</p>
            </>
          )}
          {(DEMO || found) && (
            <>
          <p className="s19__show">{title}</p>
          <div className="s19__gap-6" />
          <p className="s19__when">{when}</p>

          <div className="s19__gap-14" />
          {/* 내가 어느 쪽인지 — 할 수 있는 일이 다릅니다 */}
          <div className={`s19-role${isHost ? ' s19-role--host' : ''}`}>
            <span className="s19-role__tag">{isHost ? r.roleLabels.host : r.roleLabels.guest}</span>
            <span className="s19-role__text">{isHost ? r.hostCan : r.guestCan}</span>
          </div>

          <div className="s19__gap-26" />
          <SectionHeader
            title="타임라인"
            aside={
              isHost
                ? DEMO
                  ? '조건 바꾸기'
                  : '시간표 수정'
                : fixed
                  ? `${rows[0].at}부터`
                  : ready
                    ? `${result.callTime} 집합`
                    : undefined
            }
            onAside={isHost ? () => setTune(true) : undefined}
          />
          {!ready && !fixed && (
            <div className="lui-card s19__plan">
              <p className="s19__empty">
                {isHost
                  ? '정해진 시간표를 그대로 입력하시거나, 공연팀과 곡 수를 입력해 리허설부터 종료까지 시각을 계산하실 수 있습니다.'
                  : '주최 동아리가 아직 타임라인을 등록하지 않았습니다.'}
              </p>
              {isHost && (
                <>
                  <Button block variant="ghost" onClick={() => setTune(true)}>
                    시간표 입력
                  </Button>
                  <div className="s19__gap-14" />
                </>
              )}
            </div>
          )}
          {fixed && (
            <>
              <div className="lui-card s19__plan">
                {rows.map((row, i) => {
                  const sub = [row.until ? `${row.until}까지` : '', row.note].filter(Boolean).join(' · ')
                  const len = rowLength(row)
                  return (
                    <div key={`${row.at}-${i}`} className="s19-slot">
                      <span className="s19-slot__at">{row.at}</span>
                      <span className="s19-slot__main">
                        <span className="s19-slot__title">{row.label}</span>
                        {sub && <span className="s19-slot__sub">{sub}</span>}
                      </span>
                      {len && <span className="s19-slot__dur">{len}</span>}
                    </div>
                  )
                })}
              </div>
              <div className="s19__gap-14" />
              <div className="s19__why">
                <p className="s19__why-line">운영진이 직접 입력한 시간표입니다.</p>
              </div>
            </>
          )}
          {ready && !fixed && (
            <>
          <div className="lui-card s19__plan">
            <div className="s19-sum">
              <span className="s19-sum__item">
                <em>{result.callTime}</em>
                집합
              </span>
              <span className="s19-sum__item">
                <em>{result.startAt}</em>
                시작
              </span>
              <span className="s19-sum__item">
                <em>{result.endAt}</em>
                종료
              </span>
            </div>
            <div className="s19__line" />
            {result.slots.map((slot, i) => {
              const mine = slot.teamId === myClubId
              return (
                <div
                  key={`${slot.kind}-${i}`}
                  className={`s19-slot s19-slot--${slot.kind}${mine ? ' s19-slot--mine' : ''}`}
                >
                  <span className="s19-slot__at">{slot.at}</span>
                  <span className="s19-slot__main">
                    <span className="s19-slot__title">
                      {slot.title}
                      {mine && <span className="s19-slot__mine">우리 팀</span>}
                    </span>
                    {slot.sub && <span className="s19-slot__sub">{slot.sub}</span>}
                  </span>
                  {slot.dur > 0 && <span className="s19-slot__dur">{slot.dur}분</span>}
                </div>
              )
            })}
          </div>

          <div className="s19__gap-14" />
          <div className="s19__why">
            {result.notes.map((note) => (
              <p key={note} className="s19__why-line">
                {note}
              </p>
            ))}
          </div>
            </>
          )}

          <div className="s19__gap-26" />
          <SectionHeader
            title="공지"
            aside={canPost ? '공지 쓰기' : `${notices.length}개`}
            onAside={canPost ? () => setWriting(true) : undefined}
          />
          <div className="lui-card s19__notices">
            {board.state === 'loading' && <p className="s19__empty">불러오는 중…</p>}
            {board.state === 'offline' && (
              <p className="s19__empty">서버에 연결되지 않아 공지를 불러오지 못했습니다.</p>
            )}
            {board.state === 'failed' && <p className="s19__empty">공지를 불러오지 못했습니다.</p>}
            {board.state === 'ready' && notices.length === 0 && (
              <p className="s19__empty">{r.empty}</p>
            )}
            {notices.map((n) => (
              <button
                key={n.id}
                type="button"
                className="s19-notice"
                onClick={() => setNotice(n)}
              >
                <span className="s19-notice__head">
                  {n.pinned && <span className="s19-notice__pin">고정</span>}
                  <span className="s19-notice__title">{n.title}</span>
                </span>
                <span className="s19-notice__meta">
                  {n.by} · {n.at}
                </span>
              </button>
            ))}
          </div>

          <div className="s19__gap-26" />
            </>
          )}
        </div>
      </div>

      {/* 조건 바꾸기 — 주최만 */}
      <Sheet open={tune} title={DEMO ? '타임라인 조건' : '시간표'} onClose={closeTune}>
        {!DEMO && (
          <div className="s19-fixed">
            <span className="s19-fixed__title">시간표 직접 입력</span>
            <textarea
              className="lui-input s19-fixed__text"
              rows={7}
              value={rowsText}
              onChange={(e) => setRowsText(e.target.value)}
              placeholder={'14:00-17:30 리허설\n17:30-18:30 저녁\n18:00 관객 입장\n18:30-20:00 1부'}
            />
            <p className="s19-teams__note">
              한 줄에 하나씩 시각과 내용을 입력해 주세요. 노션이나 단체 채팅방에 있는 시간표를 그대로
              붙여 넣으셔도 됩니다. 시간표를 입력하시면 아래 계산 대신 이 시간표가 표시됩니다.
            </p>
            <span className="s19-fixed__title">곡 수로 계산하기</span>
          </div>
        )}
        {!DEMO && (
          <div className="s19-teams">
            {teams.map((team, i) => (
              <div key={i} className="s19-teams__row">
                <input
                  className="lui-input s19-teams__name"
                  placeholder="팀 이름"
                  value={team.name}
                  maxLength={40}
                  onChange={(e) => setTeam(i, { name: e.target.value })}
                />
                <span className="s19-tune__field">
                  <input
                    className="lui-input s19-teams__songs"
                    type="number"
                    min={0}
                    max={40}
                    aria-label={`${team.name || '팀'} 곡 수`}
                    value={team.songs === 0 ? '' : String(team.songs)}
                    placeholder="0"
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10)
                      setTeam(i, { songs: Number.isFinite(v) && v > 0 ? Math.min(v, 40) : 0 })
                    }}
                  />
                  <span className="s19-teams__unit">곡</span>
                </span>
                <button
                  type="button"
                  className="s19-teams__del"
                  aria-label={`${team.name || '팀'} 빼기`}
                  onClick={() => setTeams((list) => list.filter((_, at) => at !== i))}
                >
                  빼기
                </button>
              </div>
            ))}
            {teams.length < RUN_TEAMS_MAX && (
              <button
                type="button"
                className="s19-teams__add"
                onClick={() => setTeams((list) => [...list, { name: '', songs: 0, ours: false }])}
              >
                팀 추가
              </button>
            )}
            <p className="s19-teams__note">입력한 순서가 공연 순서입니다.</p>
          </div>
        )}
        <p className="lui-menu__note">
          라인업 {lineup.length}팀 기준으로 다시 계산합니다. 리허설은 공연 순서의 역순으로
          잡히고, 지연 허용은 교체 시간에 얹힙니다.
        </p>
        <div className="s19-tune">
          <label className="s19-tune__row">
            <span className="s19-tune__label">본공연 시작</span>
            <input
              className="lui-input s19-tune__input"
              type="time"
              value={opt.startAt}
              onChange={(e) => setOpt((o) => ({ ...o, startAt: e.target.value || '19:00' }))}
            />
          </label>
          {NUM.map((f) => (
            <label key={f.key} className="s19-tune__row">
              <span className="s19-tune__label">
                {f.label}
                {f.hint && <em>{f.hint}</em>}
              </span>
              <span className="s19-tune__field">
                <input
                  className="lui-input s19-tune__input"
                  type="number"
                  min={0}
                  value={String(opt[f.key])}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                <span className="s19-tune__unit">{f.unit}</span>
              </span>
            </label>
          ))}
        </div>
        {saveError && <p className="s19__err">{saveError}</p>}
        {DEMO ? (
          <Button block onClick={() => setTune(false)}>
            적용하기
          </Button>
        ) : (
          <Button block disabled={saving} onClick={savePlan}>
            {saving ? '저장하는 중…' : '저장하기'}
          </Button>
        )}
        <button
          type="button"
          className="s19-tune__reset"
          onClick={() => setOpt((o) => ({ ...DEFAULT_OPTIONS, startAt: DEMO ? DEFAULT_OPTIONS.startAt : o.startAt }))}
        >
          기본값으로 되돌리기
        </button>
      </Sheet>

      {/* 공지 쓰기 — 주최만 */}
      <Sheet open={writing} title="공지 쓰기" onClose={() => setWriting(false)}>
        <input
          className="lui-input"
          placeholder="한 줄 제목"
          value={draft.title}
          onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          maxLength={40}
        />
        <div className="s19__gap-6" />
        <textarea
          className="lui-input s19__body"
          placeholder="참여 동아리에 전할 내용"
          value={draft.body}
          onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
        />
        <div className="s19__gap-6" />
        {/*
          전에 적혀 있던 「참여 동아리 모두에게 알림이 갑니다」 는 사실이
          아니었습니다 — 알림을 보내는 길이 없습니다. 어디에 남는지만
          말합니다.
        */}
        <p className="lui-menu__note">
          올린 공지는 이 공연의 「공지」 에 남습니다. 공연 당일 이 화면을 여는 사람이 봅니다.
        </p>
        {board.error && <p className="s19__err">{board.error}</p>}
        <Button block disabled={!draft.title.trim() || board.busy} onClick={post}>
          {board.busy ? '올리는 중…' : '공지 올리기'}
        </Button>
      </Sheet>

      <Sheet open={!!notice} title={notice?.title ?? ''} onClose={() => setNotice(null)}>
        <p className="s19__notice-meta">
          {notice?.by} · {notice?.at}
        </p>
        <p className="lui-menu__note">{notice?.body}</p>
        <Button block onClick={() => setNotice(null)}>
          확인
        </Button>
        {canPost && notice?.real && (
          <button
            type="button"
            className="s19-tune__reset"
            disabled={board.busy}
            onClick={async () => {
              const id = notice.id
              setNotice(null)
              await board.remove(id)
            }}
          >
            이 공지 삭제
          </button>
        )}
      </Sheet>

      <div className="lui-bottombar">
        <Button block onClick={() => navigate(P.live(showId))}>
          관객에게 보이는 화면
        </Button>
      </div>
      {/* 운영 화면의 집은 운영 탭입니다 — 들어온 길과 켜진 탭이 같아야 합니다 */}
      <TabBar active="ops" />
    </Phone>
  )
}

export default S19Run
