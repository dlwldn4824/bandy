import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import {
  createShow,
  updateShow,
  useMyShows,
  loadMyShows,
  uploadPoster,
  posterFailMessage,
} from '../shows/myShows.ts'
import { showMissing } from '../../mocks/bandyLight.ts'
import './S10ShowNew.css'

/**
 * S10 공연 만들기 · 고치기 — Figma 213:2
 *
 * 「다음」 이 `P.show('glow')` 로 갔습니다. 공연을 만들면 **멜로딕 단독
 * 공연 상세**가 열리고, 적은 것은 어디에도 안 남았습니다. 칸에 미리 적혀
 * 있던 「멜로딕 단독 공연 〈겨울의 소리〉」 도 남의 공연 이름입니다.
 *
 * 공연을 실제로 만들고 그 공연의 상태 화면으로 보냅니다 — 만들자마자
 * 파는 게 아니라 **초안**이고, 거기서 갖출 것을 채운 뒤 예매를 엽니다.
 *
 * **고치기도 이 화면입니다.** 올린 공연을 고칠 길이 아예 없어서, 제목을
 * 잘못 적거나 일시가 바뀌면 공연을 하나 더 만들어야 했습니다. 그러면 같은
 * 공연이 둘 서고 관객은 어느 쪽에 예매해야 하는지 알 수 없습니다. 적는
 * 칸이 같으니 화면도 하나로 둡니다 — 둘로 두면 한쪽만 고치게 됩니다.
 */
const S10ShowNew = () => {
  const navigate = useNavigate()
  const { membership } = useMembership()
  /** 주소에 공연이 있으면 고치기입니다 (`/ui/show/:showId/edit`) */
  const { showId = '' } = useParams()
  const isEdit = Boolean(showId)
  // 주소로 바로 들어오면 기기에 베껴 둔 것이 아직 비어 있습니다. 서버에서
  // 받아 온 뒤에 채웁니다 — 빈 칸으로 열어 두면 사람은 고친 게 아니라
  // 지워진 줄 알고, 저장하면 **실제로 지워집니다.**
  const mine = useMyShows()
  const editing = isEdit ? (mine.find((x) => x.id === showId) ?? null) : null

  const [venue, setVenue] = useState(f.venueOptions[0].id)
  // 「직접 잡은 공연장」 은 어디인지 적어야 합니다. 전에는 고르기만 하면
  // 공연장 칸에 「직접 잡은 공연장」 이라는 **메뉴 이름**이 들어갔습니다.
  const [place, setPlace] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const [poster, setPoster] = useState<string | null>(null)
  /** 올라간 포스터의 진짜 주소. 미리 보기(blob:)는 이 기기에서만 열립니다 */
  const [posterUrl, setPosterUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')
  const [title, setTitle] = useState('')
  const [at, setAt] = useState('')

  /**
   * 고칠 공연이 도착하면 칸을 한 번 채웁니다.
   *
   * 한 번뿐입니다. 매번 채우면 사람이 고쳐 적는 동안 목록이 다시
   * 들어오면서 적던 것을 덮습니다.
   */
  const [prefilled, setPrefilled] = useState(false)
  /**
   * 「불러오는 중」 과 「그런 공연이 없다」 를 가릅니다.
   *
   * 둘을 같은 말로 적으면, 느린 연결에서 들어온 사람은 자기 공연이
   * 없어진 줄 알고 하나 더 만듭니다.
   */
  const [looked, setLooked] = useState(false)
  useEffect(() => {
    if (!isEdit) return
    void loadMyShows().finally(() => setLooked(true))
  }, [isEdit])

  useEffect(() => {
    if (!editing || prefilled) return
    setTitle(editing.title)
    setAt(editing.at)
    setVenue(editing.venue ? 'own' : 'bandy')
    setPlace(editing.venue)
    setPoster(editing.poster ?? null)
    setPosterUrl(editing.poster ?? null)
    setPrefilled(true)
  }, [editing, prefilled])
  // 적어 둔 렉사·하모닉은 멜로딕이 부른 팀입니다 (clubs/owner.ts)
  const demo = useIsDemoClub()
  // 「직접 잡은 공연장」 을 골랐으면 어디인지도 적어야 합니다
  const ready = title.trim() !== '' && at !== '' && (venue !== 'own' || place.trim() !== '')

  /**
   * 고칠 공연이 없을 때. 빈 칸을 열어 두지 않습니다 — 저장하면 모르는
   * 공연을 빈 값으로 덮어씁니다.
   */
  if (isEdit && !editing) {
    return (
      <Phone>
        <TopBar back={P.console} title="공연 고치기" />
        <div className="lui-body">
          <div className="s10">
            <div className="s10__gap-26" />
            <p className="s10__fixed">{looked ? showMissing.title : '불러오는 중…'}</p>
            {looked && <p className="s10__notice">{showMissing.body}</p>}
          </div>
        </div>
      </Phone>
    )
  }

  return (
    <Phone>
      <TopBar
        back={isEdit ? P.showStage(showId) : P.console}
        title={isEdit ? '공연 고치기' : '공연 만들기'}
      />
      <div className="lui-body">
        <div className="s10">
          {/* 이 화면의 단계는 정보 · 티켓 · 확인 입니다. 고칠 때는 단계가
              아니라 한 번에 저장하는 일이라 사다리를 두지 않습니다 */}
          {!isEdit && <Steps current={1} labels={['정보', '티켓', '확인']} />}

          {/* 포스터는 미리 보기만 브라우저에서 합니다 — 올리기는 서버가 붙은 뒤에 */}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (!file) return
              // 미리 보기는 바로, 올리기는 뒤에서. 먼저 올리고 기다리게
              // 하면 고른 게 맞는지도 모른 채 멈춰 있습니다.
              setPoster(URL.createObjectURL(file))
              setPosterUrl(null)
              setUploading(true)
              setFailed('')
              void uploadPoster(file)
                .then((url) => setPosterUrl(url))
                .catch((e) => {
                  // 미리 보기도 지웁니다. 남겨 두면 포스터가 올라간 줄
                  // 알고 만들기를 누르는데, 공연에는 안 붙습니다.
                  setPoster(null)
                  setFailed(posterFailMessage(e))
                })
                .finally(() => setUploading(false))
            }}
          />
          <button
            type="button"
            className={`lui-upload${poster ? ' lui-upload--filled' : ''}`}
            onClick={() => fileRef.current?.click()}
          >
            {poster ? (
              <img className="lui-upload__preview" src={poster} alt="고른 포스터" />
            ) : (
              <>
                <span className="lui-upload__title">{f.upload.title}</span>
                <span className="lui-upload__sub">{f.upload.sub}</span>
              </>
            )}
          </button>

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
          {/* 날짜를 글로 받으면 「11.22 (토)」 처럼 요일이 어긋납니다 */}
          <input
            className="lui-input"
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />

          <div className="s10__gap-14" />
          <span className="s10__label">공연장</span>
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
                  <span className={`lui-pill lui-pill--lg${team.pending ? '' : ' lui-pill--outline'}`}>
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
        </div>
      </div>

      <div className="lui-bottombar">
        {failed && <p className="s10__failed">{failed}</p>}
        <Button
          block
          disabled={!ready || uploading || saving}
          onClick={() => {
            setFailed('')
            setSaving(true)
            const draft = {
              title: title.trim(),
              at,
              // 밴디 연결은 아직 자리가 없는 상태입니다 — 비워 둬야
              // 「열기 전에 갖춰야 할 것」 이 공연장을 빠진 것으로 셉니다
              venue: venue === 'own' ? place.trim() : '',
              // 미리 보기 주소(blob:)가 아니라 올라간 주소를 보냅니다.
              // 미리 보기는 이 기기, 이 탭에서만 열립니다.
              poster: posterUrl ?? undefined,
            }
            void (isEdit ? updateShow(showId, draft) : createShow(draft))
              .then((made) => navigate(P.showStage(made.id)))
              .catch(() =>
                setFailed(
                  isEdit
                    ? '고친 것을 저장하지 못했어요. 적은 것은 그대로 있으니 잠시 뒤 다시 눌러 주세요.'
                    : '공연을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
                ),
              )
              .finally(() => setSaving(false))
          }}
        >
          {uploading
            ? '포스터 올리는 중…'
            : saving
              ? isEdit
                ? '저장하는 중…'
                : '만드는 중…'
              : ready
                ? isEdit
                  ? '저장하기'
                  : '만들기'
                : venue === 'own' && title.trim() && at
                  ? '공연장을 적어 주세요'
                  : '공연명과 일시를 적어 주세요'}
        </Button>
      </div>
    </Phone>
  )
}

export default S10ShowNew
