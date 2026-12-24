import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import Toggle from '../components/Toggle.tsx'
import Button from '../components/Button.tsx'
import ShopEditor from '../shows/ShopEditor.tsx'
import { usePublicShow } from '../shows/publicShow.ts'
import { useNavigate } from 'react-router-dom'
import {
  extrasFailMessage,
  loadEncoreTally,
  saveExtras,
  type Encore,
  type EncoreTally,
  type Turnout,
  turnoutRate,
  type ShopItem,
} from '../shows/extras.ts'
import { P } from '../paths.ts'
import { useGoBack } from '../useGoBack.ts'
import './S29ShowExtras.css'

/**
 * 굿즈 · 음료 · 앵콜 곡 투표 — 공연 하나에 딸린 것을 운영진이 고칩니다.
 *
 * 굿즈 목록은 「저장」 을 눌러야 올라갑니다. 앵콜 투표는 켜고 끄는 것도, 곡을
 * 빼는 것도 누르는 즉시 올라갑니다. 공연 중에 무대 옆에서 누르는 버튼이라 한
 * 번에 돼야 합니다.
 *
 * 후보는 따로 적지 않습니다. 셋리스트의 곡이 전부 들어가고, 뺄 곡만 고릅니다.
 */
const S29ShowExtras = () => {
  const { showId = '' } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack(P.showStage(showId))
  const remote = usePublicShow(showId)

  const [items, setItems] = useState<ShopItem[]>([])
  const [encore, setEncore] = useState<Encore>({ on: false, songs: [], all: [], excluded: [], revealed: false })
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState('')
  const [tally, setTally] = useState<(EncoreTally & { turnout: Turnout | null }) | null>(null)

  // 서버에서 읽은 값을 한 번만 채웁니다. 적는 도중에 덮어쓰면 안 됩니다
  useEffect(() => {
    if (loaded || remote.state !== 'found') return
    setItems(remote.sale.shop)
    setEncore(remote.sale.encore)
    setLoaded(true)
  }, [remote, loaded])

  const readTally = () => {
    void loadEncoreTally(showId)
      .then(setTally)
      .catch(() => setTally(null))
  }
  useEffect(() => {
    if (showId) readTally()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showId])

  const fail = (error: unknown) => {
    setNote('')
    setFailed(extrasFailMessage(error))
  }

  const save = () => {
    setFailed('')
    setNote('')
    setSaving(true)
    void saveExtras(showId, { shop: items.filter((item) => item.name.trim() !== '') })
      // 「공연 정보 수정」 과 같습니다 — 저장하면 들어온 화면으로 돌아갑니다
      .then(() => goBack())
      .catch((error) => {
        fail(error)
        setSaving(false)
      })
  }

  /** 투표 설정을 바로 올립니다 — 켜고 끄기와 곡 빼기 */
  const send = (
    next: { on: boolean; excluded: string[]; revealed?: boolean },
    done: (saved: Encore) => string,
  ) => {
    setFailed('')
    setNote('')
    setSwitching(true)
    void saveExtras(showId, { encore: next })
      .then((saved) => {
        setEncore(saved.encore)
        setNote(done(saved.encore))
        readTally()
      })
      .catch(fail)
      .finally(() => setSwitching(false))
  }

  const left = encore.all.length - encore.excluded.length
  const flip = (next: boolean) => {
    if (next && left < 2) {
      setNote('')
      setFailed('투표를 켜려면 셋리스트에 곡이 두 곡 이상 남아 있어야 합니다.')
      return
    }
    send({ on: next, excluded: encore.excluded }, (saved) =>
      saved.on ? '투표를 시작했습니다. 입장한 티켓에 표시됩니다.' : '투표를 종료했습니다.',
    )
  }

  /** 결과 공개 — 켜면 투표가 마감되고, 입장한 티켓에 곡별 결과가 표시됩니다 */
  const reveal = (next: boolean) => {
    send({ on: encore.on, excluded: encore.excluded, revealed: next }, (saved) =>
      saved.revealed
        ? '결과를 공개했습니다. 투표는 마감됐습니다.'
        : '결과 공개를 취소했습니다.',
    )
  }

  const toggleSong = (song: string) => {
    const out = encore.excluded.includes(song)
    const excluded = out ? encore.excluded.filter((s) => s !== song) : [...encore.excluded, song]
    // 켜 둔 채 둘 밑으로 줄이면 서버가 거절합니다 — 먼저 알려 드립니다
    if (encore.on && encore.all.length - excluded.length < 2) {
      setNote('')
      setFailed('투표 중에는 곡을 두 곡보다 적게 남길 수 없습니다.')
      return
    }
    send({ on: encore.on, excluded }, () => (out ? `「${song}」 을 다시 추가했습니다.` : `「${song}」 을 제외했습니다.`))
  }

  const countOf = (song: string) => tally?.rows.find((row) => row.song === song)?.count ?? 0

  if (remote.state === 'missing') {
    return (
      <Phone>
        <TopBar fallback={P.console} title="굿즈 · 음료 · 앵콜 투표" />
        <div className="lui-body">
          <div className="s29">
            <p className="s29__lead">공연을 찾지 못했습니다.</p>
          </div>
        </div>
      </Phone>
    )
  }

  const top = tally ? Math.max(1, ...tally.rows.map((row) => row.count)) : 1

  return (
    <Phone>
      <TopBar fallback={P.showStage(showId)} title="굿즈 · 음료 · 앵콜 투표" />
      <div className="lui-body">
        <div className="s29">
          <div className="s29__gap-14" />
          <SectionHeader title="굿즈 · 음료" aside={items.length > 0 ? `${items.length}개` : undefined} />
          <p className="s29__lead">
            등록하시면 공연 화면에 사진 · 가격 · 수량이 표시되고, 관객이 예매할 때 함께 담을 수 있습니다. 선택한 상품 금액은 티켓 금액과 함께 동아리 계좌로 입금받습니다. 수량을 입력하면 예매할 때마다 줄고, 예매를 취소하면 돌아옵니다. 현장에서 판매한 수량은 직접 줄여 주세요.
          </p>
          <div className="s29__gap-10" />
          {loaded ? (
            <ShopEditor items={items} onChange={setItems} onBusy={setBusy} />
          ) : (
            <p className="s29__lead">불러오는 중…</p>
          )}

          <div className="s29__gap-26" />
          <SectionHeader title="앵콜 곡 투표" aside={encore.revealed ? '결과 공개됨' : encore.on ? '받는 중' : '꺼짐'} />
          <div className="lui-card s29__switch">
            <span className="s29__switch-text">
              <b>입장한 티켓에서 투표 받기</b>
              <span>셋리스트의 곡이 입장 확인이 끝난 관객의 티켓에 표시됩니다. 예매 하나에 한 표입니다.</span>
            </span>
            <Toggle
              on={encore.on}
              onChange={flip}
              label="앵콜 곡 투표"
              disabled={!loaded || switching || encore.all.length < 2}
            />
          </div>

          <div className="s29__gap-14" />
          <div className="lui-card s29__switch">
            <span className="s29__switch-text">
              <b>결과 공개</b>
              <span>
                공개 전에는 관객에게 투표율만 표시됩니다. 켜시면 투표를 마감하고, 입장한 관객의 티켓에 곡별
                결과가 표시됩니다.
              </span>
            </span>
            <Toggle
              on={encore.revealed}
              onChange={reveal}
              label="앵콜 투표 결과 공개"
              disabled={!loaded || switching || encore.all.length < 2}
            />
          </div>

          <div className="s29__gap-14" />
          {encore.all.length === 0 ? (
            <div className="lui-card s29__empty">
              <p>셋리스트를 입력하시면 곡이 여기에 표시됩니다.</p>
              <button type="button" className="s29__fill" onClick={() => navigate(P.showEdit(showId))}>
                셋리스트 입력
              </button>
            </div>
          ) : (
            <div className="lui-card s29__songs">
              <div className="s29__songs-head">
                <b>
                  후보 {left}곡{encore.excluded.length > 0 ? ` · ${encore.excluded.length}곡 제외` : ''}
                </b>
                {tally && (
                  <button type="button" className="s29__refresh" onClick={readTally}>
                    {tally.total}표{tally.turnout ? ` · 투표율 ${turnoutRate(tally.turnout)}%` : ''} · 새로고침
                  </button>
                )}
              </div>
              {encore.all.map((song) => {
                const out = encore.excluded.includes(song)
                const n = countOf(song)
                return (
                  <div key={song} className={`s29__song${out ? ' s29__song--out' : ''}`}>
                    <span className="s29__song-main">
                      <span className="s29__song-name">{song}</span>
                      {!out && tally && tally.total > 0 && (
                        <span className="s29__song-bar">
                          <span className="s29__bar-track">
                            <span className="s29__bar-fill" style={{ width: `${(n / top) * 100}%` }} />
                          </span>
                          <span className="s29__bar-count">{n}표</span>
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="s29__song-act"
                      disabled={switching}
                      onClick={() => toggleSong(song)}
                    >
                      {out ? '다시 추가' : '제외'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
          <p className="s29__hint">셋리스트를 수정하시면 후보도 같이 바뀝니다.</p>

          <div className="s29__gap-26" />
        </div>
      </div>

      <div className="lui-bottombar">
        {failed && <p className="s29__failed">{failed}</p>}
        {note && <p className="s29__note">{note}</p>}
        <Button block disabled={!loaded || busy || saving} onClick={save}>
          {busy ? '사진 올리는 중…' : saving ? '저장하는 중…' : '저장하기'}
        </Button>
      </div>
    </Phone>
  )
}

export default S29ShowExtras
