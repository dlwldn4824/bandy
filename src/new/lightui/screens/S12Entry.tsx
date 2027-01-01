import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { P } from '../paths.ts'
import { deposits, entryDesk as e } from '../../mocks/bandyLight.ts'
import { freshClub, useIsDemoClub } from '../clubs/owner.ts'
import {
  deskFailMessage,
  isToday,
  markAttended,
  useDesk,
  useEntryFeed,
  type DeskRow,
} from '../pay/clubDesk.ts'
import { forget } from '../local/outbox.ts'
import { useRemembered } from '../local/remember.ts'
import { COPY } from '../pay/ticketState.ts'
import scanFrame from '../assets/scan-frame.svg'
import EntryScanner, { type ScanResult } from '../tickets/EntryScanner.tsx'
import CoachMarks, { type CoachStep } from '../components/CoachMarks.tsx'
import './S12Entry.css'
import { DEMO } from '../demo.ts'

/**
 * S12 입장 관리 · QR — Figma 215:2
 *
 * 입장시킨 기록이 `useState` 였습니다. 공연 당일 들여보낸 사람이 **화면 한
 * 번 나가면 전부 날아갔고**, 잘못 들여보낸 사람을 되돌릴 길도 없었습니다.
 * 입장은 여기서 끝나는 일이 아니라 정산과 다음 공연까지 가는 기록입니다.
 *
 * 그래서 둘을 지킵니다.
 *
 *   되돌리는 길   들여보낸 줄마다 「입장 취소」. 입구에서 남을 먼저
 *                 들여보내는 일은 실제로 일어납니다
 *   끊겨도 멈추지 않음  기기에 먼저 적고 연결되면 올립니다. 대신 **아직
 *                 못 올린 건수를 그대로 보여 줍니다** — 공연장은 인터넷이
 *                 잘 안 되고, 올라간 척하면 공연이 끝난 뒤에 기록이 없습니다
 *
 * 찾는 대상은 **입금이 끝난 사람**입니다. 확인 전인 사람도 같이 보여 주되
 * 입장은 막습니다 — 현장에서 「왜 안 되는지」 와 「어디서 푸는지」 를 같이
 * 말해 줘야 줄이 서지 않습니다.
 */
const hhmm = (ms: number | null | undefined) => {
  if (!ms) return ''
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 전화번호 끝 네 자리. 네 자리가 다 있을 때만 씁니다 */
const tailOf = (row: DeskRow) => (row.phoneTail?.length === 4 ? row.phoneTail : '')

/** 「일반 2매 · 19:02」 */
const rowSub = (row: DeskRow) => {
  const when = hhmm(row.attendedAt ?? row.pendingAt)
  return [`일반 ${row.headcount}매`, when].filter(Boolean).join(' · ')
}

/** 입구에서 건네줄 것 — 「핀뱃지 1개, NFC 키링 1개」 */
const goodsOf = (row: DeskRow) => row.goodsText || '구매한 굿즈 · 음료 없음'

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 「방금 입장」 칸을 띄워 두는 시간 — 지나면 이름이 아래 목록에만 남습니다 */
const LATEST_MS = 20_000

/** QR 을 처음 찍는 운영진에게 — 버튼 이름은 화면에 적힌 그대로 씁니다 */
const COACH: CoachStep[] = [
  {
    target: 'scan',
    title: '1. QR 스캔 시작',
    body: '누르면 카메라가 켜집니다.\n처음 한 번은 카메라 사용을 허용해 주세요.\n관객 티켓의 QR을 사각형 안에 맞추면 소리가 나고 입장 처리됩니다.',
  },
  {
    target: 'scan',
    title: '2. 카메라 전환',
    body: '카메라를 켜면 「전면 카메라로 전환」이 나옵니다.\n아이패드를 세워 두고 관객이 직접 찍을 때 씁니다.',
  },
  {
    target: 'count',
    title: '3. 입장 인원',
    body: '지금까지 입장한 인원입니다.\n입장 처리는 공연 당일에만 됩니다.\n그 전에는 카메라가 잘 읽는지 테스트만 할 수 있습니다.',
  },
  {
    target: 'recent',
    title: '4. 방금 입장',
    body: '입장한 사람이 여기에 표시됩니다.\n잘못 처리했으면 「입장 취소」를 누릅니다.\n인터넷이 끊겨도 입장 처리는 되고, 연결되면 자동으로 전송됩니다.',
  },
  {
    target: 'find',
    title: '5. 이름으로 찾기',
    body: 'QR이 인식되지 않으면 예매자 이름으로 찾아 「입장」을 누릅니다.\n입금 확인 전인 예매는 입장되지 않습니다.\n그럴 때는 「입금 확인하기」로 먼저 확인합니다.',
  },
]

const S12Entry = () => {
  const navigate = useNavigate()
  const [finding, setFinding] = useState(false)
  const [coached, setCoached] = useRemembered<boolean>('coachEntry', false)
  const [q, setQ] = useState('')
  const { rows, shows, load, why, waiting, refused, reload } = useDesk()
  // 적어 둔 42명은 멜로딕의 11.22 공연 관객입니다 (clubs/owner.ts)
  const demo = useIsDemoClub()

  /**
   * 오늘 공연만 봅니다. 입장 데스크는 공연 당일에 여는 화면인데 우리
   * 동아리 예매를 통째로 그리면, 다음 달 공연 예매자가 오늘 입구에
   * 서 있는 것처럼 보입니다.
   */
  const today = useMemo(() => shows.filter((s) => isToday(s.startsAt)), [shows])
  const todayIds = useMemo(() => new Set(today.map((s) => s.id)), [today])
  const live = today.length > 0
  // 카메라는 공연 당일에만 켜집니다 — 언제 켜지는지 말해 둡니다
  const next = shows
    .filter((s) => s.startsAt && s.startsAt > Date.now())
    .sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0]
  const nextDay = next?.startsAt
    ? new Date(next.startsAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
    : ''

  const mine = useMemo(
    () => rows.filter((r) => todayIds.has(r.eventId)),
    [rows, todayIds],
  )
  const entered = useMemo(
    () =>
      mine
        .filter((r) => r.payState === 'entered')
        .sort((a, b) => (b.attendedAt ?? b.pendingAt ?? 0) - (a.attendedAt ?? a.pendingAt ?? 0)),
    [mine],
  )

  /**
   * 적어 둔 공연을 보여 주는 길 — 오늘 공연이 서버에 없을 때만.
   *
   * 여기도 `useState` 였습니다. 데모로 보여 주다가 화면을 한 번 나가면
   * 방금 들여보낸 사람이 사라졌습니다 (`local/remember.ts`).
   */
  const mock = demo && !live
  const [mockIn, setMockIn] = useRemembered<string[]>('entry.mock', [])

  // 입구 기기에서 찍은 입장을 이 화면을 띄워 둔 다른 기기도 받아 봅니다
  useEntryFeed(live)
  /**
   * 가장 최근에 들어온 사람 — 무엇을 샀는지 크게 보여 줍니다. 잠깐만 띄웁니다.
   * 한 번 들어온 사람의 이름이 다음 사람이 올 때까지 계속 떠 있었습니다.
   * shortcut: 기기 시계와 서버 시계가 20초 넘게 다르면 안 뜨거나 오래 남습니다, 그런 기기가 나오면 받은 때를 기기에서 재기
   */
  const newest = live ? entered[0] : undefined
  const newestAt = newest ? (newest.attendedAt ?? newest.pendingAt ?? 0) : 0
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const left = newestAt + LATEST_MS - Date.now()
    if (left <= 0) return
    // 조금 일찍 울려도 지워지게 여유를 둡니다
    const id = window.setTimeout(() => setNow(Date.now()), left + 50)
    return () => window.clearTimeout(id)
  }, [newestAt])
  const latest = newest && now - newestAt < LATEST_MS ? newest : undefined

  const capacity = live ? today.reduce((sum, s) => sum + s.capacity, 0) : mock ? e.capacity : 0
  const count = live ? entered.reduce((sum, r) => sum + r.headcount, 0) : mock ? e.entered + mockIn.length : 0

  const recent = live
    ? entered.slice(0, 8).map((r) => ({
        key: r.id,
        initial: r.name.slice(0, 1),
        name: r.name,
        sub: r.goodsText ? `${rowSub(r)} · ${r.goodsText}` : rowSub(r),
        pending: r.pending === true,
        undo: () => markAttended(r.id, false),
      }))
    : mock
      ? [
          ...mockIn.map((name) => ({
            key: name,
            initial: name.slice(0, 1),
            name,
            sub: '일반 1매',
            pending: false,
            undo: () => setMockIn(mockIn.filter((x) => x !== name)),
          })),
          ...e.recent.map((r) => ({
            key: r.name,
            initial: r.initial,
            name: r.name,
            sub: r.sub,
            pending: false,
            undo: undefined,
          })),
        ]
      : []

  /**
   * QR 을 읽었을 때.
   *
   * QR 에는 입장 코드만 들어 있습니다. 이미 받아 둔 오늘 명단에서 찾으니
   * 인터넷이 끊겨도 읽힙니다 (입장 기록은 기기에 적어 두고 나중에 올립니다).
   *
   * 들여보내는 기준은 「이름으로 찾기」 와 같습니다. 입금이 확인된 예매만
   * 들어갑니다. QR 로는 되고 이름으로는 안 되면 줄 선 사람마다 결과가
   * 달라집니다.
   */
  const onScan = (raw: string): ScanResult => {
    const code = raw.trim().toUpperCase()
    const row = mine.find((r) => r.entryCode !== '' && r.entryCode === code)
    if (!row) {
      const other = rows.find((r) => r.entryCode !== '' && r.entryCode === code)
      // 공연 날이 아니면 미리 시험해 보는 것 — 누구 티켓인지만 보여 주고 입장 처리는 하지 않습니다
      return other
        ? {
            tone: live ? 'bad' : 'ok',
            title: live ? '오늘 공연 티켓이 아닙니다' : 'QR 인식 완료 · 입장 처리는 공연 당일에',
            body: `${other.name} · 일반 ${other.headcount}매 · ${other.eventTitle || '다른 공연'} 예매입니다.`,
          }
        : {
            tone: 'bad',
            title: '우리 명단에 없는 QR 입니다',
            body: '방금 예매한 사람이면 명단을 새로고침해 주세요. 이름으로도 찾을 수 있습니다.',
          }
    }
    const who = `${row.name} · 일반 ${row.headcount}매`
    if (row.payState === 'cancelled' || row.payState === 'refunded') {
      return { tone: 'bad', title: '취소한 예매입니다', body: who }
    }
    if (row.payState === 'entered') {
      return { tone: 'warn', title: '이미 입장한 티켓입니다', body: who }
    }
    if (row.payState !== 'confirmed') {
      return {
        tone: 'bad',
        title: '입금 확인 전입니다',
        body: `${who}. 입금 관리에서 확인하면 입장 처리할 수 있습니다.`,
      }
    }
    markAttended(row.id, true)
    return { tone: 'ok', title: '입장', body: `${who} · ${goodsOf(row)}` }
  }

  /** 이름으로 찾기 — 오늘 예매한 사람 중에서 */
  const found = useMemo(() => {
    const needle = q.trim()
    if (!needle) return []
    if (live) {
      // 숫자만 적으면 전화번호 뒷자리로 찾습니다 — 같은 이름이 둘일 때 가릅니다
      const byTail = /^\d{2,4}$/.test(needle)
      return mine
        .filter((r) => (byTail ? tailOf(r).endsWith(needle) : r.name.includes(needle)) && r.payState !== 'cancelled' && r.payState !== 'refunded')
        .slice(0, 20)
    }
    if (!mock) return []
    return [
      // 적어 둔 예매자 명단입니다 — 서버에 오늘 공연이 없을 때만 섭니다
      ...(DEMO ? deposits.paid.map((r) => ({ ...r, ok: true })) : []),
      ...(DEMO ? deposits.needCheck.map((r) => ({ ...r, ok: false })) : []),
    ].filter((r) => r.name.includes(needle))
  }, [q, live, mock, mine])

  return (
    <Phone>
      <TopBar
        fallback={P.console} title="입장 관리"
        right={
          <MoreMenu
            items={[
              { label: '입금 관리', to: P.deposits },
              { label: '화면 안내 다시 보기', onSelect: () => setCoached(false) },
              {
                label: '입장 안내',
                note: 'QR이 인식되지 않으면 이름으로 찾아 입장 처리해 주세요. 잘못 처리했다면 해당 예매의 「입장 취소」를 눌러 주세요. 인터넷이 끊겨도 입장 처리는 되고, 연결되면 자동으로 전송됩니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        {/* 카메라는 늘 켭니다. 공연 날이 아니면 읽기만 하고 입장 처리는 하지 않습니다(onScan) */}
        {!mock ? (
          <EntryScanner
            hint={
              live
                ? e.scanHint
                : next
                  ? `미리 테스트해 볼 수 있습니다. 입장 처리는 공연 당일(${nextDay})에 됩니다.`
                  : '미리 테스트해 볼 수 있습니다. 입장 처리는 공연 당일에 됩니다.'
            }
            onCode={onScan}
          />
        ) : (
          <div className="s12__scan">
            <img src={scanFrame} alt="" />
            <p className="s12__scan-hint">
              {e.scanHint}
            </p>
          </div>
        )}

        <div className="s12__body">
          {latest && (
            <>
              <div className="lui-card s12__latest" role="status">
                <span className="s12__latest-when">
                  방금 입장{hhmm(latest.attendedAt ?? latest.pendingAt) && ` · ${hhmm(latest.attendedAt ?? latest.pendingAt)}`}
                </span>
                <span className="s12__latest-who">
                  {latest.name} <span>일반 {latest.headcount}매</span>
                </span>
                <span className="s12__latest-goods">{goodsOf(latest)}</span>
                {latest.addonDue > 0 && (
                  <span className="s12__latest-due">
                    추가 구매분 {won(latest.addonDue)}은 입금 확인 전입니다.
                  </span>
                )}
              </div>
              <div className="s12__gap-14" />
            </>
          )}
          <div className="lui-card s12__count" data-coach="count">
            <div className="s12__count-top">
              <span>
                <span className="s12__count-now">{count}</span>
                <span className="s12__count-of">/ {capacity}명 입장</span>
              </span>
              {/* 오늘 공연이 없으면 「진행 중」 이 아닙니다 */}
              {(live || mock) && <span className="lui-pill lui-pill--lg">{e.badge}</span>}
            </div>
            <span className="s12__bar">
              <span style={{ width: `${capacity > 0 ? Math.min(100, (count / capacity) * 100) : 0}%` }} />
            </span>
            {live && today.length === 1 && <span className="s12__which">{today[0].title}</span>}
            {live && today.length > 1 && (
              <span className="s12__which">오늘 공연 {today.length}개의 입장을 함께 관리합니다</span>
            )}
          </div>

          {/* 아직 안 올라간 것 — 올라간 척하지 않습니다 */}
          {waiting.length > 0 && (
            <>
              <div className="s12__gap-14" />
              <div className="lui-card s12__queued">
                <p className="s12__queued-title">저장 대기 중인 입장 {waiting.length}건</p>
                <p className="s12__queued-body">
                  기기에 저장되어 있으며, 인터넷에 연결되면 자동으로 전송됩니다. 공연이 끝나기 전에 전송되어야 정산에 반영됩니다.
                </p>
                <Button variant="ghost" size="sm" onClick={reload}>
                  지금 전송하기
                </Button>
              </div>
            </>
          )}

          {/* 서버가 거절한 것 — 까닭과 할 일을 그 자리에서 */}
          {refused.map((p) => (
            <div key={p.id} className="lui-card s12__refused">
              <p className="s12__refused-title">
                {typeof p.body.reservationId === 'string'
                  ? (rows.find((r) => r.id === p.body.reservationId)?.name ?? '예매 한 건')
                  : '예매 한 건'}
                {' — '}
                저장하지 못했습니다
              </p>
              <p className="s12__refused-body">{deskFailMessage(p.error)}</p>
              <div className="s12__refused-acts">
                <Button variant="ghost" size="sm" onClick={() => navigate(P.deposits)}>
                  입금 관리
                </Button>
                <Button variant="ghost" size="sm" onClick={() => forget(p.id)}>
                  목록에서 삭제
                </Button>
              </div>
            </div>
          ))}

          {/* 적어 둔 공연을 보여 주는 중이면 서버 얘기를 하지 않습니다 */}
          {!mock && load === 'offline' && (
            <>
              <div className="s12__gap-14" />
              <p className="s12__offline">
                인터넷에 연결되지 않아 마지막으로 저장된 명단을 보고 있습니다. 입장 처리는 그대로
                됩니다.
              </p>
            </>
          )}
          {!mock && load === 'refused' && (
            <>
              <div className="s12__gap-14" />
              <p className="s12__offline">{deskFailMessage(why)}</p>
            </>
          )}

          <div className="s12__gap-26" />
          <SectionHeader title="방금 입장" aside={String(recent.length)} />
          <div className="lui-card s12__recent" data-coach="recent">
            {recent.length === 0 && <p className="s12__empty">{freshClub.entryBody}</p>}
            {recent.map((row) => (
              <ListRow
                key={row.key}
                avatar={row.initial}
                title={row.name}
                sub={row.pending ? `${row.sub} · 저장 대기 중` : row.sub}
                slotInteractive
                slot={
                  row.undo ? (
                    /* 되돌릴 수 없는 단추를 두지 않습니다 — 잘못 들여보낸 사람 */
                    <button type="button" className="s12__undo" onClick={row.undo}>
                      입장 취소
                    </button>
                  ) : (
                    <span className="lui-pill lui-pill--lg lui-pill--outline">완료</span>
                  )
                }
              />
            ))}
          </div>

          {/* 잔여석도 멜로딕 공연의 것입니다 */}
          {mock && (
            <>
              <div className="s12__gap-26" />
              <SectionHeader title="현장 판매" />
              <div className="lui-card s12__onsite">
                <ListRow
                  title={e.onsite.title}
                  sub={e.onsite.sub}
                  chevron
                  onClick={() => navigate(P.deposits)}
                />
              </div>
            </>
          )}

          <div className="s12__gap-14" />
          <div className="s12__pair" data-coach="find">
            {/* 규칙 1 — 기본 버튼은 「입장 마감」 하나 */}
            <Button variant="ghost" onClick={() => setFinding(true)}>
              이름으로 찾기
            </Button>
            <Button onClick={() => navigate(P.settlement)}>입장 마감</Button>
          </div>
        </div>
      </div>

      {!coached && <CoachMarks steps={COACH} onDone={() => setCoached(true)} />}
      <Sheet open={finding} title="이름으로 찾기" onClose={() => setFinding(false)}>
        <input
          className="lui-input"
          value={q}
          onChange={(ev) => setQ(ev.target.value)}
          placeholder="이름 또는 전화번호 뒷자리"
          maxLength={20}
          autoFocus
        />
        {q.trim() === '' ? (
          <p className="lui-menu__note">
            {live
              ? '예매할 때 입력한 이름이나 전화번호 뒷자리로 찾습니다. 오늘 공연 예매자만 나옵니다.'
              : '예매할 때 입력한 이름으로 찾습니다.'}
          </p>
        ) : found.length === 0 ? (
          <p className="lui-menu__note">
            「{q.trim()}」 으로 예매한 사람이 없습니다. 다른 이름으로 예매했을 수 있습니다.
          </p>
        ) : (
          <div className="lui-card s12__found">
            {live
              ? (found as DeskRow[]).map((r) => (
                  <ListRow
                    key={r.id}
                    title={r.name}
                    sub={`일반 ${r.headcount}매${tailOf(r) ? ` · 뒷자리 ${tailOf(r)}` : ''} · ${COPY[r.payState].pill}${r.pending ? ' · 저장 대기 중' : ''}`}
                    slotInteractive
                    slot={
                      r.payState === 'entered' ? (
                        <button type="button" className="s12__undo" onClick={() => markAttended(r.id, false)}>
                          입장 취소
                        </button>
                      ) : r.payState === 'confirmed' ? (
                        <Button size="sm" onClick={() => markAttended(r.id, true)}>
                          입장
                        </Button>
                      ) : (
                        /* 막는 데서 끝내지 않습니다 — 어디서 푸는지까지 */
                        <button
                          type="button"
                          className="s12__blocked"
                          onClick={() => {
                            setFinding(false)
                            navigate(P.deposits)
                          }}
                        >
                          입금 확인하기
                        </button>
                      )
                    }
                  />
                ))
              : (found as { name: string; sub: string; ok: boolean }[]).map((r) => (
                  <ListRow
                    key={`${r.name}-${r.sub}`}
                    title={r.name}
                    sub={r.ok ? r.sub : `${r.sub} · 입금 확인 전`}
                    slotInteractive
                    slot={
                      mockIn.includes(r.name) ? (
                        <button
                          type="button"
                          className="s12__undo"
                          onClick={() => setMockIn(mockIn.filter((x) => x !== r.name))}
                        >
                          입장 취소
                        </button>
                      ) : r.ok ? (
                        <Button size="sm" onClick={() => setMockIn([r.name, ...mockIn])}>
                          입장
                        </Button>
                      ) : (
                        <button
                          type="button"
                          className="s12__blocked"
                          onClick={() => {
                            setFinding(false)
                            navigate(P.deposits)
                          }}
                        >
                          입금 확인하기
                        </button>
                      )
                    }
                  />
                ))}
          </div>
        )}
      </Sheet>
    </Phone>
  )
}

export default S12Entry
