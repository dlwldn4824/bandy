import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TabBar from '../components/TabBar.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import { P } from '../paths.ts'
import { connections as c } from '../../mocks/bandyLight.ts'
import { useMembership } from '../auth/membership.ts'
import { DEMO } from '../demo.ts'
import ConnectionGraph from '../components/ConnectionGraph.tsx'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import { downloadConnectionImage } from '../share/share.ts'
import { exchangeDate, sharedShowLine, useExchange } from '../clubs/exchange.ts'
import ExchangeSheet from '../clubs/ExchangeSheet.tsx'
import { useClubDirectory } from '../clubs/directory.ts'
import { useMyShows } from '../shows/myShows.ts'
import { subjectParticle } from '../korean.ts'
import Face from '../components/Face.tsx'
import { clubMatches } from '../clubs/match.ts'
import './C1Connections.css'

/**
 * C1 우리의 연결 — Figma 264:2
 *
 * 두 가지가 한 화면에 있습니다.
 *
 *   받은 신청 · 보낸 신청  — 교류를 **맺는** 자리
 *   교류 동아리            — 맺어진 것
 *
 * 전에는 둘 다 없었습니다. `rows` 가 `DEMO ? c.list : []` 로 박혀 있어서
 * 데모를 끄면 늘 빈 목록이었고, 신청을 받을 자리가 아예 없었습니다 —
 * 서버에는 받은함이 있는데 화면이 안 불렀습니다.
 *
 * 관계 그래프(합동 공연·응원 횟수)는 그 기록을 만드는 길이 아직 없어서
 * 데모에서만 그립니다. 적어 둔 여섯 팀을 실제 동아리에 보여 주면, 자기가
 * 여섯 팀과 공연한 줄 압니다.
 *
 * 그래프에 딸린 글도 같습니다. 「선으로 쌓입니다」 「굵기는 함께한
 * 횟수입니다」 「네 단계」 는 그래프가 있을 때만 맞는 말이라 데모에서만
 * 쓰고, 데모 밖에서는 신청과 수락에 대해서만 말합니다.
 */
const C1Connections = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  /*
    교류는 동아리가 맺습니다 — 보고 있는 내 동아리의 운영진일 때만 열립니다.

    `kind === 'club'` 을 보던 줄이 있었는데, 공연장이라는 사람 종류가
    없어지면서 같이 지웠습니다. 이제 소속은 동아리뿐입니다.
  */
  const seat = membership?.role === 'manager' ? membership : null
  const owner = membership?.clubName ?? ''
  const exchange = useExchange(seat?.clubId)
  const { pendingReceived, pendingSent, declinedSent, partners, markSeen } = exchange

  const [archiveOpen, setArchiveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<'done' | 'failed' | null>(null)
  /** 거절은 한 번 누르면 상대에게 그대로 전해집니다 — 한 번 더 묻습니다 */
  const [refusing, setRefusing] = useState<string | null>(null)
  const [unlinking, setUnlinking] = useState<string | null>(null)

  /*
    동아리를 찾아 여기서 바로 신청합니다. 전에는 「다른 동아리 페이지에서 신청하실
    수 있습니다」 라고만 하고, 그 페이지를 찾는 길은 이 화면에 없었습니다.
  */
  const directory = useClubDirectory()
  const [q, setQ] = useState('')
  /** 동아리가 올린 로고 — 교류 줄에는 이름만 와서 목록에서 찾아 씁니다 */
  const logoOf = (clubId: string) => directory.find((club) => club.id === clubId)?.logo
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null)
  const myShows = useMyShows()
  const found = q.trim()
    ? directory
        .filter((club) => club.id !== seat?.clubId)
        .filter((club) => clubMatches(club, q))
        .slice(0, 6)
    : []
  /** 그 동아리와 지금 어떤 사이인가 — 이미 맺었거나 답을 기다리는 곳에는 다시 못 보냅니다 */
  const tieWith = (clubId: string): string => {
    if (partners.some((p) => p.clubId === clubId)) return '교류 중'
    if (pendingSent.some((s) => s.toClubId === clubId)) return '답을 기다리는 중'
    if (pendingReceived.some((r) => r.fromClubId === clubId)) return '받은 신청이 있습니다'
    return ''
  }
  /** 우리 지난 공연 — 「같이 한 공연」 칸을 채울 거리 */
  const pastShows = myShows
    .filter((s) => s.at && new Date(s.at).getTime() < Date.now())
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((s) => ({ title: s.title, when: s.at.slice(0, 7).replace('-', '.') }))

  /** 이 화면이 받은함입니다 — 열어 본 신청은 안 본 표시를 지웁니다 */
  useEffect(() => {
    markSeen()
  }, [markSeen])

  /** 데모 그래프의 여섯 팀 — 실제 동아리에는 안 보여 줍니다 */
  const demoRows: typeof c.list = DEMO && !seat ? c.list : []

  // 「이미지로 저장해 공유할 수 있어요」 — 맺어진 교류를 그림으로 옮깁니다
  const bands = partners.length
    ? partners.map((p) => ({
        initial: p.clubName.slice(0, 1),
        name: p.clubName,
        sub: p.since ? `${exchangeDate(p.since)}부터 교류` : '교류 중',
        warm: true,
      }))
    : demoRows.map((row) => ({
        initial: row.initial,
        name: row.name,
        sub: row.sub,
        warm: row.warm,
      }))

  const saveImage = async () => {
    setSaving(true)
    setSaved(null)
    const result = await downloadConnectionImage(
      DEMO
        ? { owner: owner || c.ownerName, year: new Date().getFullYear(), bands, caption: c.lead }
        : {
            owner,
            year: new Date().getFullYear(),
            bands,
            caption: '밴디에서 교류를 맺은 동아리입니다.',
            title: [`${owner}${subjectParticle(owner)} 교류 중인`, `동아리 ${bands.length}곳`],
          },
    )
    setSaving(false)
    setSaved(result === 'downloaded' ? 'done' : 'failed')
  }

  /**
   * 교류 끊기.
   *
   * 서버는 신청한 쪽과 받은 쪽에 각각 다른 동작을 둡니다 — 우리가 걸었던
   * 것은 물리고(`withdraw`), 우리가 받아 준 것은 거절로 돌립니다
   * (`respond`). 화면에서는 둘 다 「교류 끊기」 한 가지입니다.
   */
  const unlink = async (connectionId: string, incoming: boolean) => {
    if (incoming) await exchange.respond(connectionId, 'decline')
    else await exchange.withdraw(connectionId)
    setUnlinking(null)
  }

  return (
    <Phone>
      <TopBar
        title="우리의 연결"
        right={
          <MoreMenu
            items={
              DEMO
                ? [
                    { label: '교류 단계란?', sub: '어떻게 올라가는지 보기', to: P.connectionStages },
                    { label: '최근 연결된 동아리', to: P.connected },
                  ]
                : [
                    { label: '교류는 어떻게 맺나요?', sub: '신청부터 수락까지', to: P.connectionStages },
                    // 맺은 곳이 없으면 열어도 보여 줄 것이 없습니다
                    ...(partners.length > 0
                      ? [{ label: '최근 연결된 동아리', to: P.connected }]
                      : []),
                  ]
            }
          />
        }
      />
      <div className="lui-body">
        <div className="c1">
          <div className="c1__gap-14" />
          <h1 className="c1__headline">
            {partners.length > 0
              ? `${owner}${subjectParticle(owner)} 교류 중인 동아리 ${partners.length}곳`
              : owner
                ? `${owner}${subjectParticle(owner)} 만난 밴드`
                : '아직 만난 밴드가 없어요'}
          </h1>

          {(seat || DEMO) && (
            <>
              <div className="c1__gap-14" />
              <p className="c1__lead">
                {seat
                  ? '동아리를 찾아 교류를 신청하실 수 있고, 받은 신청은 이 화면에서 수락하실 수 있습니다.'
                  : c.lead}
              </p>
            </>
          )}

          {/* 교류를 걸고 받는 것은 운영진 일입니다 — 부원·관객에게는 그
              자리를 세우지 않습니다. 다른 길로 보내지도 않습니다. */}
          {!seat && (
            <>
              <div className="c1__gap-26" />
              <p className="c1__none c1__none--card">
                교류는 동아리 운영진이 맺습니다. 동아리를 등록하거나 운영진으로
                가입하시면 이 화면에서 신청을 보내고 받으실 수 있습니다.
              </p>
            </>
          )}

          {/* 부원은 받은함을 못 엽니다. 「0곳」 이라고 적으면 틀린 말일 수 있어서,
              수락된 교류가 실제로 뜨는 동아리 페이지로 보냅니다. */}
          {!DEMO && !seat && membership && (
            <>
              <div className="c1__gap-14" />
              <Button block variant="ghost" onClick={() => navigate(P.club(membership.clubId))}>
                {membership.clubName} 페이지에서 교류 동아리 보기
              </Button>
            </>
          )}

          {demoRows.length > 0 && (
            <>
              <div className="c1__gap-14" />
              <ConnectionGraph owner={owner} onSelect={(id) => navigate(P.connection(id))} />

              <div className="c1__gap-14" />
              <div className="c1__legend">
                {c.legend.map((item) => (
                  <span key={item.label} className="c1__legend-item">
                    <span className={`c1__legend-bar c1__legend-bar--${item.tone}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            </>
          )}

          {seat && (
            <>
              <div className="c1__gap-26" />
              <SectionHeader title="동아리 찾기" />
              <input
                className="lui-input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="동아리 이름이나 학교"
                maxLength={40}
              />
              {q.trim() && (
                <div className="lui-card c1__list c1__found">
                  {found.length === 0 && (
                    <p className="c1__none">밴디에 등록된 동아리 중에는 없습니다.</p>
                  )}
                  {found.map((club) => {
                    const tie = tieWith(club.id)
                    return (
                      <ListRow
                        key={club.id}
                        avatar={<Face initial={club.name.slice(0, 1)} src={club.logo} />}
                        title={club.name}
                        sub={tie || [club.school, '같이 한 공연 등록 · 교류 신청'].filter(Boolean).join(' · ')}
                        chevron
                        onClick={() =>
                          tie ? navigate(P.club(club.id)) : setAsking({ id: club.id, name: club.name })
                        }
                      />
                    )
                  })}
                </div>
              )}
            </>
          )}

          {/* 받은 신청 — 답을 기다리는 쪽이 있는 자리라 맨 위에 둡니다 */}
          {seat && pendingReceived.length > 0 && (
            <>
              <div className="c1__gap-26" />
              <SectionHeader
                title="받은 교류 신청"
                aside={`${pendingReceived.length}건`}
              />
              <div className="lui-card c1__asks">
                {pendingReceived.map((ask) => (
                  <div key={ask.id} className="c1-ask">
                    <button
                      type="button"
                      className="c1-ask__who"
                      onClick={() => navigate(P.club(ask.fromClubId))}
                    >
                      <span className="c1-row__avatar">
                        <Face initial={(ask.fromClubName || '?').slice(0, 1)} src={logoOf(ask.fromClubId)} />
                      </span>
                      <span className="c1-ask__main">
                        <span className="c1-row__name">{ask.fromClubName}</span>
                        <span className="c1-row__sub">
                          {ask.createdAt ? exchangeDate(ask.createdAt) : ''}
                          {ask.requesterName ? ` · ${ask.requesterName}` : ''}
                        </span>
                      </span>
                      <span className="c1-row__chev">›</span>
                    </button>
                    {ask.sharedShow && (
                      <p className="c1-ask__word">
                        같이 한 공연 등록 요청 · {sharedShowLine(ask.sharedShow)}
                      </p>
                    )}
                    {ask.message && <p className="c1-ask__word">{ask.message}</p>}
                    {refusing === ask.id ? (
                      <div className="c1-ask__acts">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={exchange.busy === ask.id}
                          onClick={() => void exchange.respond(ask.id, 'decline')}
                        >
                          거절할게요
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRefusing(null)}>
                          그만두기
                        </Button>
                      </div>
                    ) : (
                      <div className="c1-ask__acts">
                        <Button
                          size="sm"
                          disabled={exchange.busy === ask.id}
                          onClick={() => void exchange.respond(ask.id, 'accept')}
                        >
                          {exchange.busy === ask.id ? '…' : '수락'}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRefusing(ask.id)}>
                          거절
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* 보낸 신청 — 답을 기다리는 것과 거절된 것 */}
          {seat && (pendingSent.length > 0 || declinedSent.length > 0) && (
            <>
              <div className="c1__gap-26" />
              <SectionHeader title="보낸 신청" aside={`${pendingSent.length}건 대기`} />
              <div className="lui-card c1__list">
                {pendingSent.map((mine) => (
                  <div key={mine.id} className="c1-ask">
                    <button
                      type="button"
                      className="c1-ask__who"
                      onClick={() => navigate(P.club(mine.toClubId))}
                    >
                      <span className="c1-row__avatar">
                        <Face initial={(mine.toClubName || '?').slice(0, 1)} src={logoOf(mine.toClubId)} />
                      </span>
                      <span className="c1-ask__main">
                        <span className="c1-row__name">{mine.toClubName}</span>
                        <span className="c1-row__sub">답을 기다리고 있어요</span>
                      </span>
                      <span className="c1-row__chev">›</span>
                    </button>
                    <div className="c1-ask__acts">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={exchange.busy === mine.id}
                        onClick={() => void exchange.withdraw(mine.id)}
                      >
                        {exchange.busy === mine.id ? '…' : '신청 취소'}
                      </Button>
                    </div>
                  </div>
                ))}
                {declinedSent.map((gone) => (
                  <ListRow
                    key={gone.id}
                    avatar={(gone.toClubName || '?').slice(0, 1)}
                    title={gone.toClubName}
                    sub="받아들여지지 않았어요. 다시 신청할 수 있어요"
                    chevron
                    onClick={() => navigate(P.club(gone.toClubId))}
                  />
                ))}
              </div>
            </>
          )}

          {exchange.error && (
            <>
              <div className="c1__gap-14" />
              <p className="c1__bad">{exchange.error}</p>
            </>
          )}

          {/* 데모 밖에서 운영진이 아닌 사람은 목록을 못 읽습니다. 못 읽은 것을
              「0곳」 으로 세우지 않습니다. */}
          {(seat || DEMO) && (
            <>
              <div className="c1__gap-26" />
              <SectionHeader
                title={seat ? '교류 동아리' : '연결된 밴드'}
                aside={`${seat ? partners.length : demoRows.length}곳`}
              />
              <div className="lui-card c1__list">
                {seat && partners.length === 0 && (
                  <p className="c1__none">
                    위에서 동아리를 찾아 신청하시면 상대에게 전달됩니다. 상대가 수락하면 두 동아리
                    모두에 교류 동아리로 표시됩니다.
                  </p>
                )}
                {!seat && demoRows.length === 0 && (
                  <p className="c1__none">
                    교류를 맺으면 이 목록에 표시됩니다.
                  </p>
                )}
                {partners.map((peer) => (
                  <div key={peer.connectionId} className="c1-ask">
                    <button
                      type="button"
                      className="c1-ask__who"
                      onClick={() => navigate(P.club(peer.clubId))}
                    >
                      <span className="c1-row__avatar">
                        <Face initial={peer.clubName.slice(0, 1)} src={logoOf(peer.clubId)} />
                      </span>
                      <span className="c1-ask__main">
                        <span className="c1-row__name">{peer.clubName}</span>
                        <span className="c1-row__sub">
                          {peer.since ? `${exchangeDate(peer.since)}부터` : '교류 중'}
                          {peer.incoming ? ' · 먼저 신청해 왔어요' : ' · 우리가 신청했어요'}
                        </span>
                        {peer.sharedShow && (
                          <span className="c1-row__sub">
                            같이 한 공연 · {sharedShowLine(peer.sharedShow)}
                          </span>
                        )}
                      </span>
                      <span className="c1-row__chev">›</span>
                    </button>
                    {unlinking === peer.connectionId ? (
                      <div className="c1-ask__acts">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={exchange.busy === peer.connectionId}
                          onClick={() => void unlink(peer.connectionId, peer.incoming)}
                        >
                          끊을게요
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setUnlinking(null)}>
                          그만두기
                        </Button>
                      </div>
                    ) : (
                      <div className="c1-ask__acts">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setUnlinking(peer.connectionId)}
                        >
                          교류 끊기
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {demoRows.map((row) => (
                  <button
                    key={row.name}
                    type="button"
                    className="c1-row"
                    onClick={() => navigate(P.connection(row.id))}
                  >
                    <span className="c1-row__avatar">{row.initial}</span>
                    <span className="c1-row__main">
                      <span className="c1-row__name">{row.name}</span>
                      <span className="c1-row__sub">{row.sub}</span>
                      <span className="c1-row__track">
                        <span
                          className={`c1-row__fill${row.warm ? ' c1-row__fill--warm' : ''}`}
                          style={{ width: `${row.ratio * 100}%` }}
                        />
                      </span>
                    </span>
                    <span className="c1-row__chev">›</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {bands.length > 0 && (
            <>
              <div className="c1__gap-26" />
              <div className="lui-card c1__archive">
                <ListRow
                  avatar={DEMO ? c.archive.initial : '↓'}
                  title={DEMO ? c.archive.title : '교류 동아리 모아보기'}
                  sub={c.archive.sub}
                  chevron
                  onClick={() => setArchiveOpen(true)}
                />
                {/* 설명 화면(C3)으로 가는 길 — 평소엔 눈에 띌 필요가 없어 맨 아래에 둡니다 */}
                <ListRow
                  avatar={c.stagesRow.initial}
                  title={DEMO ? c.stagesRow.title : '교류는 어떻게 맺나요?'}
                  sub={DEMO ? c.stagesRow.sub : '신청하고 수락하면 맺어집니다'}
                  chevron
                  onClick={() => navigate(P.connectionStages)}
                />
              </div>
            </>
          )}

          {(seat || DEMO) && (
            <>
              <div className="c1__gap-14" />
              <p className="c1__notice">
                {seat
                  ? '수락한 교류만 두 동아리의 공개 프로필에 표시됩니다. 기다리는 신청과 거절한 신청은 우리만 봅니다.'
                  : c.notice}
              </p>
            </>
          )}
        </div>
      </div>
      <Sheet
        open={archiveOpen}
        title={DEMO ? `올해 만난 밴드 ${bands.length}팀` : `교류 동아리 ${bands.length}곳`}
        onClose={() => setArchiveOpen(false)}
      >
        {/*
          「모아보기」 를 눌렀는데 저장 버튼만 있었습니다. 사진으로 내려받아야 교류
          동아리가 보이는 꼴이라, 목록을 먼저 보여 주고 저장은 그 아래에 둡니다.
        */}
        {partners.length > 0 && (
          <div className="c1__sheet-list">
            {partners.map((peer) => (
              <ListRow
                key={peer.connectionId}
                avatar={<Face initial={peer.clubName.slice(0, 1)} src={logoOf(peer.clubId)} />}
                title={peer.clubName}
                sub={
                  peer.sharedShow
                    ? `같이 한 공연 · ${sharedShowLine(peer.sharedShow)}`
                    : peer.since
                      ? `${exchangeDate(peer.since)}부터 교류`
                      : '교류 중'
                }
                chevron
                onClick={() => {
                  setArchiveOpen(false)
                  navigate(P.club(peer.clubId))
                }}
              />
            ))}
          </div>
        )}
        <p className="lui-menu__note">
          연결 지도를 인스타 세로 크기(1080×1350)로 그려 사진으로 내려받습니다. 스토리나 피드에
          그대로 올리면 됩니다.
        </p>
        <Button block disabled={saving} onClick={saveImage}>
          {saving ? '만드는 중…' : '이미지로 저장'}
        </Button>
        {saved === 'done' && <p className="c1__saved">저장했어요. 사진첩을 확인해 주세요.</p>}
        {saved === 'failed' && (
          <p className="c1__saved c1__saved--bad">저장하지 못했어요. 다시 눌러 주세요.</p>
        )}
      </Sheet>
      <TabBar active="club" />
      {seat && asking && (
        <ExchangeSheet
          open
          from={seat}
          alsoManages={[]}
          onSwitchFrom={() => {}}
          toClubName={asking.name}
          sending={exchange.busy !== null}
          error={exchange.error}
          pastShows={pastShows}
          onSend={(message, shared) => exchange.request(asking.id, message, undefined, shared)}
          onClose={() => {
            exchange.clearError()
            setAsking(null)
            setQ('')
          }}
        />
      )}
    </Phone>
  )
}

export default C1Connections
