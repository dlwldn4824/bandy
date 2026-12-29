import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { showForm as f } from '../../mocks/bandyLight.ts'
import { useMembership } from '../auth/membership.ts'
import { useIsDemoClub } from '../clubs/owner.ts'
import ShopEditor from '../shows/ShopEditor.tsx'
import type { ShopItem } from '../shows/extras.ts'
import PosterPicker from '../shows/PosterPicker.tsx'
import { createShow } from '../shows/myShows.ts'
import CoHosts from '../shows/CoHosts.tsx'
import type { CoHost } from '../shows/hostLine.ts'
import NaverFind from '../shows/NaverFind.tsx'
import SetlistTable from '../shows/SetlistTable.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import CoachMarks, { type CoachStep } from '../components/CoachMarks.tsx'
import { useRemembered } from '../local/remember.ts'
import './S10ShowNew.css'

/**
 * S10 공연 만들기 — Figma 213:2
 *
 * 「다음」 이 `P.show('glow')` 로 갔습니다. 공연을 만들면 **멜로딕 단독
 * 공연 상세**가 열리고, 적은 것은 어디에도 안 남았습니다. 칸에 미리 적혀
 * 있던 「멜로딕 단독 공연 〈겨울의 소리〉」 도 남의 공연 이름입니다.
 *
 * 공연을 실제로 만들고 그 공연의 상태 화면으로 보냅니다 — 만들자마자
 * 파는 게 아니라 **초안**이고, 거기서 갖출 것을 채운 뒤 예매를 엽니다.
 *
 * ## 지난 공연
 *
 * 이 화면은 **앞으로 올 공연**만 만들 수 있는 것처럼 생겼습니다. 그런데
 * 갓 들어온 동아리의 페이지는 그동안 해 온 공연이 하나도 없는 채로
 * 시작합니다 — 처음 보는 사람에게는 활동이 없는 동아리로 읽힙니다.
 *
 * 그래서 **지난 날짜를 고르면 폼이 그에 맞게 바뀝니다.** 이미 끝난
 * 공연에는 예매도 좌석도 함께 설 팀도 없으니, 제목 · 날짜 · 공연장 ·
 * 포스터 · 셋리스트만 받고 단계를 「마감」 으로 두고 올립니다.
 *
 * 무엇을 하는 중인지 글자로 분명히 둡니다. 예매를 열려다 잘못 누른
 * 것이면 거기서 알아채야 합니다.
 */
/** 공연을 처음 만드는 운영진에게 — 버튼 이름은 화면에 적힌 그대로 씁니다 */
const COACH: CoachStep[] = [
  { target: 'title', title: '1. 공연명', body: '관객에게 보이는 공연 이름입니다.\n40자까지 입력할 수 있습니다.' },
  {
    target: 'at',
    title: '2. 일시',
    body: '공연 날짜와 시작 시간을 고릅니다.\n지난 날짜를 고르면 예매 없이 「지난 공연」 기록으로 올라갑니다.',
  },
  {
    target: 'more',
    title: '3. 추가 정보',
    body: '포스터 · 공연장 · 가격 · 굿즈를 지금 입력하려면 누릅니다.\n비워 두어도 만든 뒤 「공연 정보 수정」에서 입력할 수 있습니다.\n가격을 비워 두면 무료 공연이 됩니다.',
  },
  {
    target: 'make',
    title: '4. 만들기',
    body: '공연명과 일시를 입력하면 「만들기」 버튼이 켜집니다.\n누르면 공연이 만들어지고 「공연 상태」 화면으로 넘어갑니다.\n처음에는 우리 동아리에만 보이는 초안입니다.\n단계를 「예매 중」으로 바꿔야 누구나 예매할 수 있습니다.',
  },
]

const S10ShowNew = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  const [params] = useSearchParams()
  // 「직접 잡은 공연장」 은 어디인지 적어야 합니다. 전에는 고르기만 하면
  // 공연장 칸에 「직접 잡은 공연장」 이라는 **메뉴 이름**이 들어갔습니다.
  const [place, setPlace] = useState('')
  /** 지난 공연에만 받습니다 — 앞으로 올 공연은 자리가 잡힌 뒤에 적습니다 */
  const [address, setAddress] = useState('')
  // 비우면 무료 선착순 · 좌석 제한 없음 — 만든 뒤 「공연 정보 수정」에서도 고칠 수 있습니다
  const [price, setPrice] = useState('')
  const [capacity, setCapacity] = useState('')
  const numberOf = (v: string) => Number(v.replace(/[^0-9]/g, '')) || 0
  const [setlist, setSetlist] = useState('')
  /** 올라간 포스터의 진짜 주소. 미리 보기(blob:)는 이 기기에서만 열립니다 */
  const [poster, setPoster] = useState('')
  const [posterBusy, setPosterBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')
  const [coached, setCoached] = useRemembered<boolean>('coachShowNew', false)
  const [title, setTitle] = useState('')
  const [at, setAt] = useState('')
  // 적어 둔 렉사·하모닉은 멜로딕이 부른 팀입니다 (clubs/owner.ts)
  const demo = useIsDemoClub()

  /**
   * 지난 공연을 올리는 중인가.
   *
   * 날짜를 골랐으면 **날짜가 정합니다** — 주소로 들어온 쪽(`?past=1`)이
   * 아니라. 지난 공연을 올리려고 들어왔다가 다음 달을 골랐으면 그건
   * 앞으로 올 공연이고, 거꾸로도 그렇습니다.
   */
  /** 함께 여는 동아리 — 연합 공연 */
  const [coHosts, setCoHosts] = useState<CoHost[]>([])
  /** 굿즈 · 음료. 만든 뒤에도 공연 상태 화면에서 고칠 수 있습니다 */
  const [shop, setShop] = useState<ShopItem[]>([])
  const [shopBusy, setShopBusy] = useState(false)
  const askedPast = params.get('past') === '1'
  const past = at ? new Date(at).getTime() < Date.now() : askedPast

  // 공연장은 비워 둘 수 있습니다. 아직 못 잡은 공연도 초안으로 올려 두고,
  // 예매를 열기 전에 채웁니다 (공연 상태 화면이 빠진 것으로 셉니다)
  const ready = title.trim() !== '' && at !== ''

  /*
    간편 생성 (2026-12-14). 처음에는 공연명 · 일시만 보입니다 — 두둥처럼
    이름과 날짜로 먼저 만들고, 나머지는 「공연 상태」 의 체크리스트에서
    채웁니다. 지금 다 적고 싶으면 「더 적기」 로 폅니다. 지난 공연을
    올릴 때는 그 자리에서 다 적는 것이 전부라 처음부터 폅니다.
  */
  const [more, setMore] = useState(false)
  const showAll = more || past

  return (
    <Phone>
      <TopBar
        fallback={P.console}
        title={past ? '지난 공연 올리기' : '공연 만들기'}
        right={<MoreMenu items={[{ label: '화면 안내 다시 보기', onSelect: () => setCoached(false) }]} />}
      />
      <div className="lui-body">
        <div className="s10">
          {past ? (
            /* 예매를 열려다 잘못 누른 것이 아니어야 합니다 */
            <p className="s10__past">
              <b>이미 끝난 공연을 기록으로 올리는 중입니다.</b>
              예매는 열리지 않고, 동아리 페이지의 「지난 공연」 에 남습니다. 앞으로 올 공연을
              올리려면 일시를 오늘 이후로 선택해 주세요.
            </p>
          ) : null}
          {/* 「정보 · 티켓 · 확인」 세 단계를 그려 두었는데 다음 단계가 없었습니다 —
              누르면 곧바로 만들어지고 공연 상태로 갑니다. 단계 표시를 뺐습니다 */}

          {showAll && (
            <>
              <div className="s10__gap-14" />
              <PosterPicker poster={poster} onChange={setPoster} onBusy={setPosterBusy} />
            </>
          )}

          <div className="s10__gap-14" />
          <span className="s10__label">공연명</span>
          <input
            className="lui-input"
            data-coach="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={f.titlePlaceholder}
            maxLength={40}
          />

          {showAll && (
            <>
              <div className="s10__gap-14" />
              <span className="s10__label">주최 동아리</span>
              {/* 내 동아리는 고르는 값이 아닙니다. 연합 공연이면 함께 여는 곳을 더합니다 */}
              <CoHosts
                hostId={membership?.clubId ?? ''}
                hostName={membership?.clubName ?? ''}
                value={coHosts}
                onChange={setCoHosts}
              />
            </>
          )}

          <div className="s10__gap-14" />
          <span className="s10__label">일시</span>
          {/* 날짜를 글로 받으면 「11.22 (토)」 처럼 요일이 어긋납니다.
              지난 날짜도 그대로 받습니다 — 그게 지난 공연을 올리는 길입니다 */}
          <input
            className="lui-input"
            data-coach="at"
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />

          {!showAll && (
            <>
              <p className="s10__hint">
                공연명과 일시만 입력하시면 만들어집니다. 포스터 · 공연장 · 가격 · 셋리스트는 만든 뒤
                「공연 정보 수정」에서 입력할 수 있고, 빠진 것은 「공연 상태」에 표시됩니다. 가격을 비워 두면 무료로 열립니다.
              </p>
              <div className="s10__gap-14" />
              <button type="button" className="s10-more" data-coach="more" onClick={() => setMore(true)}>
                추가 정보 입력 (선택) — 포스터 · 공연장 · 가격 · 셋리스트 · 굿즈
              </button>
            </>
          )}

          {showAll && (
          <>
          <div className="s10__gap-14" />
          <span className="s10__label">공연장</span>

          {/* 이미 끝난 공연에 「밴디가 빈 날을 찾아 연결」 은 물을 것이
              없습니다. 그 공연은 어디서 했는지가 이미 정해져 있습니다 */}
          {past ? (
            <>
              <input
                className="lui-input"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="예) 복합문화공간 몽향"
                maxLength={80}
              />
              <NaverFind query={place} />
              <div className="s10__gap-14" />
              <span className="s10__label">공연장 주소</span>
              <input
                className="lui-input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="예) 서울 노원구 동일로 239길 53"
                maxLength={160}
              />
            </>
          ) : (
            <>
              {/* 공연장은 직접 잡은 곳만 받습니다. 「밴디가 빈 날을 찾아 연결」 은
                  아직 되는 일이 아니라 뺐습니다. 고를 수 있으면 되는 줄 압니다 */}
                <input
                  className="lui-input"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="예) 몽향 · 노원구 공릉동"
                  maxLength={40}
                />
                <NaverFind query={place} />
                {/* 주소가 있어야 지도에 찍힙니다. 이름만으로는 같은 이름의
                    다른 가게에 꽂힐 수 있어 찾지 않습니다 */}
                <div className="s10__gap-14" />
                <span className="s10__label">공연장 주소</span>
                <input
                  className="lui-input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="예) 서울 노원구 동일로 239길 53"
                  maxLength={160}
                />
                <p className="s10__hint">
                  정해지지 않았으면 비워 두고 예매 전에 입력해 주세요. 도로명 주소를 입력하면 지도에 표시됩니다.
                </p>

                <div className="s10__gap-14" />
                <span className="s10__label">티켓 가격</span>
                <input
                  className="lui-input"
                  type="text"
                  inputMode="numeric"
                  value={price}
                  onChange={(e) => setPrice(e.target.value.replace(/[^0-9,]/g, ''))}
                  placeholder="비워 두면 무료"
                  maxLength={9}
                />
                <div className="s10__gap-14" />
                <span className="s10__label">좌석</span>
                <input
                  className="lui-input"
                  type="text"
                  inputMode="numeric"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value.replace(/[^0-9,]/g, ''))}
                  placeholder="비워 두면 제한 없음"
                  maxLength={7}
                />
                <p className="s10__hint">
                  무료 공연은 예매하는 순간 확정되고 계좌 안내가 나오지 않습니다. 굿즈 · 음료를 함께 사면 해당 금액만 입금받습니다.
                </p>
            </>
          )}

          {/*
            셋리스트를 적을 칸이 아예 없었습니다. 서버는 `description` 을
            진작 받고 있었고 공연 상세도 그걸 그려 주는데, **적는 자리만**
            없어서 어느 공연에도 셋리스트가 안 들어갔습니다.

            앞으로 올 공연에도 받습니다. 보통은 공연이 가까워져야 곡이
            정해지니, 지금 비워 두고 나중에 고쳐도 된다고 적어 둡니다.
          */}
          <div className="s10__gap-14" />
          <span className="s10__label">셋리스트{past ? '' : ' (선택)'}</span>
          <SetlistTable value={setlist} onChange={setSetlist} max={2000} />
          {!past && <p className="s10__hint">곡이 정해지면 「공연 정보 수정」에서 입력할 수 있습니다</p>}

          {!past && (
            <>
              <div className="s10__gap-14" />
              <span className="s10__label">함께 공연하는 팀</span>
              <div className="lui-card s10__lineup">
                {(demo ? f.lineup : []).map((team) => (
                  <ListRow
                    key={team.name}
                    avatar={team.initial}
                    title={team.name}
                    sub={team.sub}
                    slot={
                      <span
                        className={`lui-pill lui-pill--lg${team.pending ? '' : ' lui-pill--outline'}`}
                      >
                        {team.state}
                      </span>
                    }
                  />
                ))}
                <ListRow
                  avatar={f.invite.initial}
                  title={f.invite.title}
                  sub={f.invite.sub}
                  chevron
                  onClick={() => navigate(P.recruitNew)}
                />
              </div>

              <div className="s10__gap-14" />
              <span className="s10__label">굿즈 · 음료</span>
              <ShopEditor items={shop} onChange={setShop} onBusy={setShopBusy} />
              <p className="s10__hint">
                나중에 「공연 상태」 의 「굿즈 · 음료 · 앵콜 투표」 에서 수정하실 수 있습니다. 앵콜 곡 투표도 같은 화면에서 켜고 끌 수 있습니다.
              </p>

              <div className="s10__gap-26" />
              <p className="s10__notice">{f.notice}</p>
            </>
          )}
          </>
          )}

          <div className="s10__gap-26" />
        </div>
      </div>

      <div className="lui-bottombar" data-coach="make">
        {failed && <p className="s10__failed">{failed}</p>}
        <Button
          block
          disabled={!ready || posterBusy || shopBusy || saving}
          onClick={() => {
            setFailed('')
            setSaving(true)
            void createShow({
              title: title.trim(),
              at,
              // 비워 두면 「열기 전에 갖춰야 할 것」 이 공연장을 빠진 것으로 셉니다
              venue: place.trim(),
              venueAddress: address.trim() || undefined,
              coHosts,
              setlist: setlist.trim(),
              ...(past ? {} : { price: numberOf(price), capacity: numberOf(capacity) }),
              shop: past ? undefined : shop.filter((item) => item.name.trim() !== ''),
              // 올린 순간 이미 끝난 공연입니다. 초안으로 두면 우리만
              // 보여서 동아리 페이지의 「지난 공연」 에 안 뜹니다.
              stage: past ? 'closed' : 'draft',
              // 미리 보기 주소(blob:)가 아니라 올라간 주소를 보냅니다.
              poster: poster || undefined,
            })
              .then((made) =>
                // 지난 공연은 동아리 페이지에 남는 것이 전부입니다 —
                // 남은 것을 그 자리에서 보여 줍니다
                navigate(
                  past
                    ? membership?.clubId
                      ? P.club(membership.clubId)
                      : P.show(made.id)
                    : P.showStage(made.id),
                  // 뒤로를 눌렀을 때 방금 낸 양식으로 돌아가지 않게 그 자리를 바꿉니다
                  { replace: true },
                ),
              )
              .catch(() => setFailed('공연을 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'))
              .finally(() => setSaving(false))
          }}
        >
          {posterBusy
            ? '포스터 올리는 중…'
            : shopBusy
              ? '사진 올리는 중…'
            : saving
              ? past
                ? '올리는 중…'
                : '만드는 중…'
              : ready
                ? past
                  ? '지난 공연 올리기'
                  : '만들기'
                : '공연명과 일시를 입력해 주세요'}
        </Button>
      </div>
      {!coached && <CoachMarks steps={COACH} onDone={() => setCoached(true)} />}
    </Phone>
  )
}

export default S10ShowNew
