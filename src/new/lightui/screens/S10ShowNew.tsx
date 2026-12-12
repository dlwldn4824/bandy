import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import Steps from '../components/Steps.tsx'
import ListRow from '../components/ListRow.tsx'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { showForm as f } from '../../mocks/bandyLight.ts'
import { useMembership } from '../auth/membership.ts'
import { useIsDemoClub } from '../clubs/owner.ts'
import PosterPicker from '../shows/PosterPicker.tsx'
import { createShow } from '../shows/myShows.ts'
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
const S10ShowNew = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  const [params] = useSearchParams()
  const [venue, setVenue] = useState(f.venueOptions[0].id)
  // 「직접 잡은 공연장」 은 어디인지 적어야 합니다. 전에는 고르기만 하면
  // 공연장 칸에 「직접 잡은 공연장」 이라는 **메뉴 이름**이 들어갔습니다.
  const [place, setPlace] = useState('')
  /** 지난 공연에만 받습니다 — 앞으로 올 공연은 자리가 잡힌 뒤에 적습니다 */
  const [address, setAddress] = useState('')
  const [setlist, setSetlist] = useState('')
  /** 올라간 포스터의 진짜 주소. 미리 보기(blob:)는 이 기기에서만 열립니다 */
  const [poster, setPoster] = useState('')
  const [posterBusy, setPosterBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')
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
  const askedPast = params.get('past') === '1'
  const past = at ? new Date(at).getTime() < Date.now() : askedPast

  // 「직접 잡은 공연장」 을 골랐으면 어디인지도 적어야 합니다
  const ready =
    title.trim() !== '' && at !== '' && (past || venue !== 'own' || place.trim() !== '')

  return (
    <Phone>
      <TopBar back={P.console} title={past ? '지난 공연 올리기' : '공연 만들기'} />
      <div className="lui-body">
        <div className="s10">
          {past ? (
            /* 예매를 열려다 잘못 누른 것이 아니어야 합니다 */
            <p className="s10__past">
              <b>이미 끝난 공연을 기록으로 올리는 중입니다.</b>
              예매는 열리지 않고, 동아리 페이지의 「지난 공연」 에 남습니다. 앞으로 올 공연을
              올리려면 일시를 오늘 이후로 골라 주세요.
            </p>
          ) : (
            /* 이 화면의 단계는 정보 · 티켓 · 확인 입니다 */
            <Steps current={1} labels={['정보', '티켓', '확인']} />
          )}

          <div className="s10__gap-14" />
          <PosterPicker poster={poster} onChange={setPoster} onBusy={setPosterBusy} />

          <div className="s10__gap-14" />
          <span className="s10__label">공연명</span>
          <input
            className="lui-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={f.titlePlaceholder}
            maxLength={40}
          />

          <div className="s10__gap-14" />
          <span className="s10__label">주최 동아리</span>
          {/* 내 동아리입니다 — 고르는 값이 아닙니다 */}
          <p className="s10__fixed">{membership?.clubName ?? '우리 동아리'}</p>

          <div className="s10__gap-14" />
          <span className="s10__label">일시</span>
          {/* 날짜를 글로 받으면 「11.22 (토)」 처럼 요일이 어긋납니다.
              지난 날짜도 그대로 받습니다 — 그게 지난 공연을 올리는 길입니다 */}
          <input
            className="lui-input"
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />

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
              <div className="lui-radios">
                {f.venueOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`lui-radio${venue === opt.id ? ' lui-radio--on' : ''}`}
                    onClick={() => setVenue(opt.id)}
                    aria-pressed={venue === opt.id}
                  >
                    <span className="lui-radio__dot" />
                    <span className="lui-radio__main">
                      <span className="lui-radio__title">{opt.title}</span>
                      <span className="lui-radio__sub">{opt.sub}</span>
                    </span>
                  </button>
                ))}
              </div>

              {venue === 'own' && (
                <>
                  <div className="s10__gap-14" />
                  <input
                    className="lui-input"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder="예) 몽향 · 노원구 공릉동"
                    maxLength={40}
                  />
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
                    도로명 주소를 입력하시면 지도 탭에 공연장이 표시됩니다. 나중에 입력하셔도 됩니다.
                  </p>
                </>
              )}

              {venue === 'bandy' && (
                // 고른 것만으로는 자리가 잡힌 게 아닙니다. 그 사실을 여기서
                // 말해 둬야 「왜 예매가 안 열리지」 로 이어지지 않습니다.
                <p className="s10__pending">
                  빈 날이 맞춰지면 알려 드려요. 자리가 잡히기 전에는 예매를 열 수 없습니다.
                </p>
              )}

              {/* 「밴디 연결」 을 골라 놓고 어떤 날이 비어 있는지 볼 데가 없으면
                  고른 적이 없는 것과 같습니다 */}
              {venue === 'bandy' && (
                <button type="button" className="s10__tovenues" onClick={() => navigate(P.openDays)}>
                  공연장 빈 날 둘러보기
                  <Icon name="chevron-right" size={15} />
                </button>
              )}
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
          <span className="s10__label">{past ? '셋리스트' : '공연 소개 · 셋리스트'}</span>
          <textarea
            className="lui-input s10__area"
            value={setlist}
            onChange={(e) => setSetlist(e.target.value.slice(0, 2000))}
            placeholder={'예)\n입장료 무료\n\n1. 페퍼톤스 — 행운을 빌어요\n2. 나상현씨밴드 — 찬란'}
          />
          <p className="s10__hint">
            {setlist.length} / 2000자 · 한 줄에 한 곡
            {past ? '' : ' · 곡이 정해지면 「공연 정보 수정」 에서 채울 수 있어요'}
          </p>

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

              <div className="s10__gap-26" />
              <p className="s10__notice">{f.notice}</p>
            </>
          )}

          <div className="s10__gap-26" />
        </div>
      </div>

      <div className="lui-bottombar">
        {failed && <p className="s10__failed">{failed}</p>}
        <Button
          block
          disabled={!ready || posterBusy || saving}
          onClick={() => {
            setFailed('')
            setSaving(true)
            void createShow({
              title: title.trim(),
              at,
              // 밴디 연결은 아직 자리가 없는 상태입니다 — 비워 둬야
              // 「열기 전에 갖춰야 할 것」 이 공연장을 빠진 것으로 셉니다
              venue: past || venue === 'own' ? place.trim() : '',
              venueAddress: past || venue === 'own' ? address.trim() : undefined,
              description: setlist.trim(),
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
                ),
              )
              .catch(() => setFailed('공연을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.'))
              .finally(() => setSaving(false))
          }}
        >
          {posterBusy
            ? '포스터 올리는 중…'
            : saving
              ? past
                ? '올리는 중…'
                : '만드는 중…'
              : ready
                ? past
                  ? '지난 공연 올리기'
                  : '만들기'
                : !past && venue === 'own' && title.trim() && at
                  ? '공연장을 적어 주세요'
                  : '공연명과 일시를 적어 주세요'}
        </Button>
      </div>
    </Phone>
  )
}

export default S10ShowNew
