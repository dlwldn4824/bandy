import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TabBar from '../components/TabBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import DarkCard from '../components/DarkCard.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { useMembership } from '../auth/membership.ts'
import { agoText, useClubNews } from '../clubs/news.ts'
import { clubFeed, showRun } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import Face from '../components/Face.tsx'
import { useFollows } from '../clubs/follows.ts'
import { useClubDirectoryLoad } from '../clubs/directory.ts'
import { useClubLogos } from '../clubs/logos.ts'
import { showsByClub } from '../shows/clubShows.ts'
import { usePublicShows } from '../shows/publicShows.ts'
import { getSession } from '../auth/kakao.ts'
import { clubFacts, clubPlace, findClubs, myFacts } from '../../mocks/auth.ts'
import { recommendClubs, whyClub } from '../recommend.ts'
import { useExchange } from '../clubs/exchange.ts'
import { CLUB_KINDS } from '../clubs/kinds.ts'
import ClubFinder from '../clubs/ClubFinder.tsx'
import Sheet from '../components/Sheet.tsx'
import ListRow from '../components/ListRow.tsx'
import { callEvents, callJoins, hasAuthToken } from '../auth/bandyApi.ts'
import './L2Clubs.css'

/**
 * L2 동아리 — 관객이 따라다니는 밴드.
 *
 * 전에는 이 탭이 모집 글과 받은 제안으로 채워져 있었습니다. 그건 운영진이
 * 하는 일이라 마이 > 운영 아래(S25)로 옮겼습니다. 탭이 다섯 칸뿐이라,
 * 관객이면서 부원인 사람이 「어느 탭에서 찾지」 하고 헤맸습니다.
 *
 * 그래서 이 탭은 관객 기준으로 다시 짰습니다 — 찜한 동아리, 그 동아리의
 * 다음 공연, 활동 소식, 추천. 부원·운영진에게는 맨 위에 우리 동아리로
 * 들어가는 줄 하나만 더 둡니다.
 */
/** 한 줄로 그리는 동아리 — 적어 둔 것과 서버에서 온 것이 같은 모양입니다 */
interface FollowCard {
  id: string
  name: string
  initial: string
  /** 올린 로고. 없으면 첫 글자를 그립니다 */
  logo: string
  sub: string
  /**
   * 다음 공연. `id` 는 서버 공연에만 있습니다 (적어 둔 데모 카드에는 없습니다).
   * 있으면 카드가 그 공연으로 바로 갑니다.
   */
  next: { id?: string; title: string; when: string; venue: string; poster: string } | null
  /** 다음 공연이 없을 때 대신 보여 줄, 가장 최근에 끝난 공연 */
  last?: { id: string; title: string; when: string; poster: string } | null
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

/** `12.26 (금) 19:00` — 카드가 앞 토막만 잘라 씁니다 */
function whenLine(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}.${d.getDate()} (${WEEKDAY[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 「우리 부원 N명이 활동」 수 — 이 기기에서 5분 동안 다시 쓰는 값 */
const PEER_TTL = 5 * 60 * 1000
let peerCache: { at: number; map: Map<string, number> } | null = null
/** 지난 공연까지 — 누가 누구와 함께 올렸는지를 셉니다. 같은 5분 */
type Hosted = { clubId?: string; coHosts?: { clubId?: string }[] }
let hostedCache: { at: number; events: Hosted[] } | null = null
const NEW_DAYS = 30 * 24 * 60 * 60 * 1000

const L2Clubs = () => {
  const navigate = useNavigate()
  const { memberships, membership, inClub, switchMembership } = useMembership()
  const myClubs = memberships
  /**
   * 한마디 — 소식은 읽기만 할 수 있었습니다.
   * 글쓰기 화면을 따로 만들면 아무도 안 쓰니 목록 바로 위에 한 줄 칸을 둡니다.
   */
  const { mine: myWords, remove } = useClubNews()

  /**
   * 내 학교에 등록된 동아리가 하나도 없는 사람.
   *
   * 지금 올라온 동아리는 광운대학교 두 곳뿐입니다. 다른 학교 사람이 가입을
   * 마치고 이 탭에 들어오면 소식도 추천도 찜한 곳도 없어서, 아무것도 없는
   * 화면 하나를 보고 나갔습니다 — 등록하는 길이 화면 어디에도 없었습니다.
   *
   * 묻는 중인지 구별해야 합니다. 그냥 빈 목록으로 보면 노을이 있는
   * 광운대학교 학생에게도 이 권유가 한 번 번쩍입니다.
   */
  const mySchool = getSession()?.school?.trim() ?? ''
  const { clubs: directory, loading: schoolLoading } = useClubDirectoryLoad(mySchool || undefined)
  /*
    학교로 한 번 더 거릅니다. 서버는 학교로 좁혀 주지만, 서버가 안 붙은
    자리에서는 적어 둔 아홉 곳이 그대로 들어옵니다 — 그걸 세면 어느
    학교 사람에게도 「이미 있다」 가 됩니다. 가입 화면과 같은 기준을
    씁니다.
  */
  const schoolClubs = useMemo(
    () => (mySchool ? findClubs(mySchool, '', directory) : []),
    [mySchool, directory],
  )
  const schoolEmpty =
    myClubs.length === 0 && !!mySchool && !schoolLoading && schoolClubs.length === 0

  /**
   * 팔로우한 동아리 — 서버에 남은 것입니다.
   *
   * 적어 둔 여섯 곳을 세우고 있었습니다. 눌러 들어가면 없는 동아리였고,
   * 「다음 공연」 포스터도 적어 둔 것이었습니다. 공연을 서버에서 읽어 오는
   * 길은 아직 없어서, 지금은 이름과 「공연 준비 중」 까지만 참입니다.
   */
  const { following: followed } = useFollows()
  const logoOf = useClubLogos()
  /**
   * 동아리마다 **다음 공연**.
   *
   * 이 탭의 큰 자리는 포스터인데, 공연을 서버에서 읽는 길이 없던 동안에는
   * 데모에서만 포스터가 섰습니다. 실제로 쓰는 사람에게는 이름만 작게 붙은
   * 줄 하나가 전부였습니다 — 「정신없다」 고 뺀 칸이 아니라, 채울 것이
   * 없어서 비어 있던 칸입니다. 이제 서버가 공연을 줍니다.
   */
  // 지난 공연까지 받습니다 — 다음 공연이 없는 동아리는 지난 공연을 보여 줍니다 (달력과 같은 목록)
  const { shows: allShows } = usePublicShows(200, true)
  const byClub = useMemo(() => showsByClub(allShows), [allShows])
  const nextShowOf = (clubId: string) => byClub.next.get(clubId) ?? null

  const real: FollowCard[] = followed.map((c) => {
    const next = nextShowOf(c.clubId)
    const last = next ? null : byClub.last.get(c.clubId)
    return {
      last: last ? { id: last.id, title: last.title, when: whenLine(last.startsAt), poster: last.poster } : null,
      id: c.clubId,
      name: c.clubName,
      initial: c.clubName.slice(0, 1),
      logo: logoOf(c.clubId),
      sub: '',
      next: next
        ? {
            id: next.id,
            title: next.title,
            when: whenLine(next.startsAt),
            venue: next.venueName,
            poster: next.poster,
          }
        : null,
    }
  })
  /*
    실제 팔로우가 **먼저**입니다.

    데모면 적어 둔 세 곳을 그대로 세우고 있었습니다. 그래서 두 곳을
    팔로우한 사람에게 마이는 「팔로우한 동아리 2곳」, 이 탭은 「3」 이라고
    말했습니다 — 같은 것을 두 화면이 다르게 셌습니다. 적어 둔 세 곳은
    팔로우가 하나도 없는 데모 화면을 채울 때만 씁니다.
  */
  const following: FollowCard[] =
    real.length > 0 || !DEMO
      ? real
      : clubFeed.following.map((c) => ({ ...c, logo: '' }))

  /*
    한 줄로 세웁니다. 공연이 있는 곳과 없는 곳을 두 줄로 나눴더니 포스터
    아래에 이름표만 따로 굴러다녔습니다.

    순서: 다음 공연이 가까운 곳 먼저, 그다음은 최근에 팔로우한 곳(서버가
    그 순서로 줍니다). 줄에는 FAV_MAX 곳까지 — 나머지는 「전체 보기」.
  */
  const FAV_MAX = 12
  const startOf = (id: string) => nextShowOf(id)?.startsAt ?? Infinity
  const favOrdered = following
    .map((c, i) => ({ c, i }))
    .sort((a, b) => startOf(a.c.id) - startOf(b.c.id) || a.i - b.i)
    .map((x) => x.c)
  const favShown = favOrdered.slice(0, FAV_MAX)
  const [allFollowsOpen, setAllFollowsOpen] = useState(false)

  /* 소식에 실제로 그릴 줄이 몇 개인가 — 0 이면 머리글도 안 그립니다 */
  const newsCount =
    myWords.length + (DEMO ? clubFeed.news.filter((n) => inClub || n.source !== 'mine').length : 0)

  // 「같은 장르 · 3km」 를 목에 적어 두는 대신 사실에서 계산합니다.
  // 근거가 모자라면 이유를 지어내지 않고 「아직 아는 게 적어서」 라고 말합니다.
  // 추천은 적어 둔 동아리 아홉 곳을 밑감으로 씁니다 — 데모에서만 섭니다.
  const demoSuggestions = useMemo(() => (DEMO ? recommendClubs(clubFacts, myFacts) : []), [])
  /**
   * 추천은 적어 둔 동아리 아홉 곳으로만 만들었습니다 — 데모 밖에서는 빈
   * 목록이라 칸째 사라졌습니다.
   *
   * 서버가 아는 것으로 만듭니다: **같은 학교에 등록된 다른 동아리**.
   * 「같은 장르 · 3km」 처럼 셀 수 없는 말은 쓰지 않습니다. 근거는 서버가
   * 센 값(올린 공연 수 · 부원 수)뿐이고, 없으면 안 적습니다.
   */
  const myIds = new Set(myClubs.map((m) => m.clubId))
  const followedIds = new Set(followed.map((c) => c.clubId))
  const fromSchool = schoolClubs.filter((c) => !myIds.has(c.id) && !followedIds.has(c.id))
  /**
   * 같은 학교에서 셋을 못 채우면 다른 학교 동아리로 채웁니다.
   *
   * 학교를 안 적은 사람(직장인 · 그 외)과, 학교에 내 동아리 말고는 등록된
   * 곳이 없는 사람에게는 이 칸이 늘 비어 있었습니다. 전체 목록은 모자랄
   * 때만 읽습니다. 동아리가 늘수록 그 읽기가 비싸집니다.
   */
  /*
    우리 동아리 부원들이 같이 하는 다른 동아리 — 서버가 수만 셉니다.
    추천 이유 「우리 부원 N명이 활동」 의 근거입니다.
  */
  // 탭을 오갈 때마다 다시 세지 않게 5분 동안은 받은 것을 씁니다
  const [peers, setPeers] = useState<Map<string, number>>(() =>
    peerCache && Date.now() - peerCache.at < PEER_TTL ? peerCache.map : new Map(),
  )
  const inSomeClub = myClubs.length > 0
  useEffect(() => {
    if (DEMO || !inSomeClub || !hasAuthToken()) return
    if (peerCache && Date.now() - peerCache.at < PEER_TTL) return
    let alive = true
    callJoins<{ peers?: { clubId: string; members: number }[] }>('peer-clubs')
      .then((r) => {
        const map = new Map((r.peers ?? []).map((x) => [x.clubId, x.members]))
        peerCache = { at: Date.now(), map }
        if (alive) setPeers(map)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [inSomeClub])

  /*
    함께 공연한 동아리 — 공연의 「함께하는 동아리」 에 우리와 같이 적힌 곳.
    다른 학교여도 이미 아는 사이라 제일 먼저 보여 줄 근거입니다.
  */
  const [hosted, setHosted] = useState<Hosted[]>(() =>
    hostedCache && Date.now() - hostedCache.at < PEER_TTL ? hostedCache.events : [],
  )
  useEffect(() => {
    if (DEMO || !inSomeClub) return
    if (hostedCache && Date.now() - hostedCache.at < PEER_TTL) return
    let alive = true
    callEvents<{ events?: Hosted[] }>('list', { includePast: true, limit: 200 })
      .then((r) => {
        hostedCache = { at: Date.now(), events: r.events ?? [] }
        if (alive) setHosted(hostedCache.events)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [inSomeClub])
  // 운영진이면 받은 교류 신청과 이미 맺은 곳을 압니다 — 신청한 곳은 위로, 맺은 곳은 뺍니다
  const exchange = useExchange(
    !DEMO && membership?.role === 'manager' ? membership.clubId : undefined,
  )

  /*
    shortcut: 동아리 전체 목록을 늘 읽습니다 (지금 다섯 곳). 함께 공연한 곳 ·
    새로 들어온 곳은 다른 학교에도 있어서 학교 목록만으로는 못 고릅니다.
    동아리가 수백 곳이 되면 이 점수를 서버에서 세도록 옮깁니다.
  */
  const needMore = !DEMO && !schoolLoading
  const { clubs: everyClub } = useClubDirectoryLoad(undefined, !needMore)
  const realSuggestions = useMemo(
    () => {
      const schoolIds = new Set(fromSchool.map((c) => c.id))
      const others = needMore
        ? everyClub.filter(
            (c) => !schoolIds.has(c.id) && !myIds.has(c.id) && !followedIds.has(c.id),
          )
        : []
      /*
        고르는 순서는 `whyClub` 에 있습니다. 카드마다 왜 떴는지를 그대로 적고,
        셀 수 없는 이유는 적지 않습니다.
      */
      const together = new Map<string, number>()
      hosted.forEach((e) => {
        const ids = [e.clubId ?? '', ...(e.coHosts ?? []).map((h) => h.clubId ?? '')].filter(Boolean)
        if (!ids.some((id) => myIds.has(id))) return
        ids.forEach((id) => together.set(id, (together.get(id) ?? 0) + 1))
      })
      const asked = new Set(exchange.pendingReceived.map((x) => x.fromClubId))
      const partnered = new Set(exchange.partners.map((x) => x.clubId))
      // 우리 동아리의 분야 · 태그 — 목록에서 우리 줄을 찾아 읽습니다
      const ours = [...schoolClubs, ...everyClub].filter((c) => myIds.has(c.id))
      const myKinds = new Set(ours.map((c) => c.category).filter((k) => k && k !== 'etc'))
      const myTags = new Set(ours.flatMap((c) => c.tags ?? []))
      const now = Date.now()
      return [...fromSchool, ...others]
        .filter((c) => !partnered.has(c.id))
        .map((c, i) => {
          const kind = c.category && myKinds.has(c.category) ? c.category : ''
          const why = whyClub({
            asked: asked.has(c.id),
            together: together.get(c.id) ?? 0,
            mates: peers.get(c.id) ?? 0,
            sameSchool: schoolIds.has(c.id),
            sameKind: CLUB_KINDS.find((k) => k.id === kind)?.label ?? '',
            sharedTags: (c.tags ?? []).filter((t) => myTags.has(t)),
            isNew: !!c.joinedAt && now - c.joinedAt < NEW_DAYS,
            connections: c.connections ?? 0,
          })
          return { c, i, why }
        })
        .sort((a, b) => b.why.score - a.why.score || a.i - b.i)
        .slice(0, 3)
        .map(({ c, why }) => {
          // 이유가 하나도 없을 때만 셀 수 있는 사실로 채웁니다
          const facts = [
            ...(c.events ? [`공연 ${c.events}회`] : []),
            // 만들 때 적은 대략의 인원 — 실제 부원 수가 아닙니다
            ...(c.members ? [`규모 약 ${c.members}명`] : []),
          ]
          return {
            club: { id: c.id, name: c.name, initial: c.name.slice(0, 1), logo: c.logo ?? '' },
            reasons: (why.reasons.length ? why.reasons : facts).slice(0, 3),
            sub: clubPlace(c),
            sameSchool: schoolIds.has(c.id),
            hasWhy: why.reasons.length > 0,
          }
        })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schoolClubs, everyClub, needMore, myClubs, followed, peers, hosted, exchange.pendingReceived, exchange.partners],
  )
  const suggestions =
    realSuggestions.length > 0
      ? realSuggestions
      : demoSuggestions.map((s) => ({ ...s, club: { ...s.club, logo: '' } }))
  const suggestReal = realSuggestions.length > 0
  const suggestWhy = suggestReal && realSuggestions.some((s) => s.hasWhy)

  return (
    <Phone>
      <div className="lui-body">
        <div className="l2">
          <div className="l2__gap-14" />
          <div className="l2__head">
            <h1 className="l2__title">동아리</h1>
          </div>
          <div className="l2__gap-12" />
          {/* 찾기 · 가입 신청 · 만들기가 이 칸 하나에서 됩니다 */}
          <ClubFinder myRoles={new Map(myClubs.map((m) => [m.clubId, m.role === 'manager' ? 'manager' : 'member']))} />

          {/* 내 학교에 아직 아무도 없을 때 — 비어 있다고 적는 대신 권유합니다.
              「첫 번째」 만 내밀면 떠안는 일처럼 들려서, 등록이 뭘 해 주는지
              한 줄 같이 둡니다. */}
          {schoolEmpty && (
            <>
              <div className="l2__gap-14" />
              <div className="lui-card l2-first">
                <p className="l2-first__title">
                  <b>{mySchool}</b>의 첫 번째 밴드가 되어 보시는 건 어떨까요?
                </p>
                <p className="l2-first__body">
                  등록하시면 공연과 교류 기록이 동아리 페이지에 남습니다. 이후 가입하는
                  부원도 동아리를 검색해 찾을 수 있습니다.
                </p>
                <Button onClick={() => navigate(P.clubPick())}>동아리 등록하기</Button>
              </div>
            </>
          )}

          {/* 동아리에 든 사람에게만 — 관객에게는 운영 자리를 아예 안 그립니다.
              「운영진만 할 수 있어요」 를 띄우는 것보다 낫습니다. 가입 입구에서
              이미 고르고 들어온 사람들이라서요. */}
          {/*
            내 동아리 — 늘 보입니다. 비어 있으면 무엇을 하면 채워지는지 말합니다.
            전에는 동아리에 안 든 사람에게 이 칸이 아예 없어서, 「내가 안 해서
            안 뜨는 건지」 알 수 없었습니다.
          */}
          <div className="l2__gap-26" />
          <SectionHeader title="내 동아리" aside={myClubs.length > 0 ? String(myClubs.length) : undefined} />
          {!(inClub && myClubs.length > 0) && (
            <div className="lui-card l2-empty">
              <p className="l2-empty__title">아직 가입한 동아리가 없습니다</p>
              <p className="l2-empty__body">
                위 칸에 동아리 이름이나 받은 참여 코드를 입력하고 「가입 신청」 을 누르세요. 찾는
                동아리가 없으면 그 자리에서 새로 만들 수 있습니다.
              </p>
            </div>
          )}
          {inClub && myClubs.length > 0 && (
            <>
              <div className="l2__gap-12" />
              {/*
                동아리 **전부** 를 한 상자에 쌓습니다.

                전에는 보고 있는 하나만 그렸습니다. 두 동아리의 운영진인
                사람에게는 나머지가 아예 없는 것처럼 보였고, 바꾸는 길은
                공연 관리 안에만 있어서 찾을 수가 없었습니다.

                동아리마다 상자를 따로 세워 봤더니 「내 것」 이 둘로 쪼개져
                보였습니다. 한 상자에 줄로 쌓습니다 — 여러 곳에 들어 있어도
                내 자리는 하나입니다.

                이름 줄만 쌓습니다. 「함께 공연할 팀 구하기」 는 동아리마다
                똑같은 줄이 하나씩 붙어 같은 말이 반복됐습니다. 동아리
                안으로 넣었습니다 — 동아리 꾸미기와 같은 자리입니다.
              */}
              <DarkCard>
                {myClubs.map((m, i) => (
                  <Fragment key={m.clubId}>
                    {i > 0 && <span className="lui-darkcard__line" />}
                    <button
                      type="button"
                      className="lui-darkcard__hit"
                      onClick={() => {
                        switchMembership(m.clubId)
                        navigate(P.club(m.clubId))
                      }}
                    >
                      <span className="lui-darkcard__head">
                        <span className="lui-darkcard__avatar">
                          <Face initial={m.clubName.slice(0, 1)} src={logoOf(m.clubId)} />
                        </span>
                        <span className="lui-darkcard__main">
                          <span className="lui-darkcard__name">{m.clubName}</span>
                          <span className="lui-darkcard__sub">
                            {m.role === 'manager' ? '운영진' : '부원'}
                          </span>
                        </span>
                        <Icon name="chevron-right" size={18} className="lui-darkcard__chev" />
                      </span>
                    </button>

                  </Fragment>
                ))}

              </DarkCard>
            </>
          )}

          <div className="l2__gap-26" />
          {/* 우리 동아리와 찜한 동아리에서 무슨 일이 있었나 — 이 탭에서 제일
              자주 볼 것. 올라온 게 없으면 머리글째 안 그립니다. 빈 머리글은
              아래 블록을 밀어내기만 합니다 */}
          <SectionHeader title="소식" aside={inClub ? '우리 · 팔로우한 동아리' : '팔로우한 동아리'} />
          {newsCount === 0 && (
            <div className="lui-card l2-empty">
              <p className="l2-empty__title">아직 올라온 소식이 없습니다</p>
              <p className="l2-empty__body">
                내 동아리나 팔로우한 동아리가 동아리 페이지에 한마디를 올리면 여기에 보입니다.
              </p>
            </div>
          )}
          {newsCount > 0 && (
            <>
          <div className="l2__gap-12" />
          {/*
            한마디를 올리는 칸은 여기 있었습니다. 뺐습니다.

            이 탭은 여러 동아리를 한꺼번에 보여 주는 자리라, 여기서 적으면
            어느 동아리 이름으로 나가는지 화면이 말해 줄 수가 없었습니다.
            「보고 있는 동아리」 라는 말을 꺼내야 했고, 그건 쓰는 사람이
            알아야 할 것이 아닙니다.

            이제 동아리 페이지(S4)에서 적습니다 — 그 페이지가 곧 그
            동아리라 헷갈릴 자리가 없습니다.
          */}

          {/* 카드도 아바타도 없이 — 읽는 것이라 글이 앞에 섭니다 */}
          <div className="l2__news">
            {/* 방금 올린 한마디가 맨 위에 — 올렸는데 안 보이면 안 올라간 줄 압니다 */}
            {myWords.map((w) => (
              <div key={w.id} className="l2-news l2-news--mine">
                <span className="l2-news__rail" aria-hidden />
                <span className="l2-news__body">
                  <span className="l2-news__text">{w.text}</span>
                  <span className="l2-news__who">
                    <span className="l2-news__from l2-news__from--mine">우리 동아리</span>
                    {w.club} · {agoText(w.at)}
                    {/* 잘못 올린 한 줄을 지울 길 — 올리기만 되고 못 지우면 못 올립니다 */}
                    <button type="button" className="l2-news__del" onClick={() => remove(w.id)}>
                      지우기
                    </button>
                  </span>
                </span>
              </div>
            ))}
            {/* 동아리에 없는 사람에게 「우리 동아리」 소식은 남의 것입니다 */}
            {/* 적어 둔 소식입니다. 「멜로딕이 공연을 올렸어요」 를 실제로 쓰는
                사람에게 보여 주면 없는 공연을 보러 갑니다. */}
            {(DEMO ? clubFeed.news : [])
              .filter((n) => inClub || n.source !== 'mine')
              .map((n) => (
              <button
                key={n.id}
                type="button"
                className="l2-news"
                onClick={() =>
                  navigate(n.to === 'show' ? P.show(showRun.showId) : P.club('melodic'))
                }
              >
                <span className="l2-news__rail" aria-hidden />
                <span className="l2-news__body">
                  <span className="l2-news__text">{n.text}</span>
                  <span className="l2-news__who">
                    <span
                      className={`l2-news__from${n.source === 'mine' ? ' l2-news__from--mine' : ''}`}
                    >
                      {n.source === 'mine' ? '우리 동아리' : '팔로우한 동아리'}
                    </span>
                    {n.club} · {n.at}
                  </span>
                </span>
              </button>
            ))}
          </div>
            </>
          )}

          {/* 추천은 적어 둔 동아리로 만듭니다 — 데모 밖에서는 빈 목록이라
              머리글과 설명만 남았습니다 */}
          <div className="l2__gap-26" />
          {suggestions.length === 0 && (
            <>
              <SectionHeader title={clubFeed.suggestTitle} />
              <div className="lui-card l2-empty">
                <p className="l2-empty__body">
                  더 보여 드릴 동아리가 아직 없습니다. 밴디에 동아리가 늘면 여기에 먼저 보입니다.
                </p>
              </div>
            </>
          )}
          {suggestions.length > 0 && (
            <>
          <SectionHeader
            title={clubFeed.suggestTitle}
            aside="더보기"
            onAside={() => navigate(P.search)}
          />
          {/* 무엇을 보고 고른 줄인지 — 근거가 바뀌면 이 문장도 바뀝니다 */}
          <p className="l2__note">
            {suggestWhy
              ? '함께 공연한 곳, 같은 학교 · 같은 분야, 새로 들어온 동아리를 먼저 보여 드립니다'
              : suggestReal
                ? '밴디에 등록된 다른 동아리입니다'
                : clubFeed.suggestNote}
          </p>
          <div className="l2__gap-12" />
          <div className="l2__sug">
            {suggestions.map(({ club, reasons, sub }) => (
              <button
                key={club.id}
                type="button"
                className="l2-sug"
                onClick={() => navigate(P.club(club.id))}
              >
                <span className="l2-sug__head">
                  <span className="l2-sug__avatar">
                    <Face initial={club.initial} src={club.logo} />
                  </span>
                  <span className="l2-sug__who">
                    <span className="l2-sug__name">{club.name}</span>
                    <span className="l2-sug__sub">{sub}</span>
                  </span>
                </span>
                {/* 근거는 한 줄로 이어 붙이지 않고 하나씩 세웁니다 — 그래야 읽힙니다 */}
                <span className="l2-sug__why">
                  {reasons.map((r) => (
                    <span key={r} className="l2-sug__reason">
                      {r}
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
            </>
          )}

          <div className="l2__gap-26" />
          <SectionHeader
            /*
              「찜한 동아리」 라고 적혀 있었습니다. 누르는 단추는 「팔로우」,
              마이의 줄은 「팔로우한 동아리」 — 한 가지를 세 가지 말로
              불렀습니다. 찜은 공연에만 씁니다.
            */
            title="팔로우한 동아리"
            aside={following.length > 0 ? String(following.length) : undefined}
          />

          {following.length === 0 ? (
            <div className="lui-card l2-empty">
              <p className="l2-empty__title">{clubFeed.emptyTitle}</p>
              <p className="l2-empty__body">{clubFeed.emptyBody}</p>
              <Button variant="ghost" onClick={() => navigate(P.search)}>
                {clubFeed.emptyCta}
              </Button>
            </div>
          ) : (
            /*
              포스터는 **공연이 있을 때만** 세웁니다.

              전에는 공연이 없어도 같은 크기의 빈 칸을 세우고 「다음 공연
              준비 중」 이라고 적었습니다. 포스터 자리는 이 줄에서 제일 큰
              자리인데, 거기에 아무것도 없다는 말이 들어앉아 있었습니다.
              찜한 곳이 늘수록 빈 칸만 늘어납니다.

              공연이 있는 곳은 포스터로, 없는 곳은 이름만 작게 — 찜한
              것을 확인하는 데는 그것으로 충분합니다.
            */
            <>
              <div className="l2__fav">
                {favShown.map((club) => (
                  <button
                    key={club.id}
                    type="button"
                    className="l2-fav"
                    /* 포스터가 있으면 공연으로, 없으면 동아리로 */
                    onClick={() => navigate(club.next?.id ? P.show(club.next.id) : club.last ? P.show(club.last.id) : P.club(club.id))}
                  >
                    {club.next || club.last?.poster ? (
                      <span className={`l2-fav__poster${club.next ? '' : ' l2-fav__poster--past'}`}>
                        {(club.next ?? club.last)?.poster ? <img src={(club.next ?? club.last)?.poster} alt="" /> : null}
                        <span className="l2-fav__badge">
                          <Face initial={club.initial} src={club.logo} />
                        </span>
                      </span>
                    ) : (
                      /* 공연이 없는 곳은 같은 크기의 판에 로고를 크게 — 빈 칸에 「준비 중」 을 적지 않습니다 */
                      <span className="l2-fav__poster l2-fav__poster--logo">
                        <span className="l2-fav__mark">
                          <Face initial={club.initial} src={club.logo} />
                        </span>
                      </span>
                    )}
                    <span className="l2-fav__name">{club.name}</span>
                    <span className="l2-fav__when">
                      {club.next
                        ? `${club.next.when.split(' ')[0]} · ${club.next.venue}`
                        : club.last
                          ? `지난 공연 · ${club.last.when.split(' ')[0]}`
                          : '아직 올린 공연 없음'}
                    </span>
                  </button>
                ))}
                {favOrdered.length > FAV_MAX && (
                  <button type="button" className="l2-fav l2-fav--more" onClick={() => setAllFollowsOpen(true)}>
                    <span className="l2-fav__poster l2-fav__poster--more">
                      <b>+{favOrdered.length - FAV_MAX}</b>
                      <span>전체 보기</span>
                    </span>
                  </button>
                )}
              </div>
              <Sheet open={allFollowsOpen} title={`팔로우한 동아리 ${favOrdered.length}곳`} onClose={() => setAllFollowsOpen(false)}>
                <div className="l2-allfav">
                  {favOrdered.map((club) => (
                    <ListRow
                      key={club.id}
                      avatar={<Face initial={club.initial} src={club.logo} />}
                      title={club.name}
                      sub={
                        club.next
                          ? `${club.next.when.split(' ')[0]} · ${club.next.title}`
                          : club.last
                            ? `지난 공연 · ${club.last.when.split(' ')[0]} · ${club.last.title}`
                            : '아직 올린 공연 없음'
                      }
                      chevron
                      onClick={() => {
                        setAllFollowsOpen(false)
                        navigate(P.club(club.id))
                      }}
                    />
                  ))}
                </div>
              </Sheet>
            </>
          )}


          <div className="l2__gap-26" />
        </div>
      </div>
      <TabBar active="club" />
    </Phone>
  )
}

export default L2Clubs
