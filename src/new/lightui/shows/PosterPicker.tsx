import { useRef, useState } from 'react'
import { uploadPoster, posterFailMessage } from './myShows.ts'
import { showForm as f } from '../../mocks/bandyLight.ts'
import './PosterPicker.css'

/**
 * 포스터 한 장 — 올리기 · 바꾸기 · 떼기.
 *
 * 공연 만들기 안에만 있었습니다. 그래서 만들 때 안 올린 포스터는 영영
 * 못 올렸고, 날짜가 바뀌어 새 포스터를 받은 동아리는 공연을 다시 만들어
 * 야 했습니다 — 예매가 들어온 공연에서는 그럴 수도 없습니다.
 *
 * 미리 보기는 바로, 올리기는 뒤에서 합니다. 먼저 올리고 기다리게 하면
 * 고른 게 맞는지도 모른 채 멈춰 있습니다. 미리 보기 주소(`blob:`)는 이
 * 기기 이 탭에서만 열리니, 공연에 적는 것은 올라간 주소뿐입니다.
 */
const PosterPicker = ({
  poster,
  onChange,
  onBusy,
}: {
  /** 지금 공연에 붙어 있는 포스터 주소. 없으면 빈 값 */
  poster: string
  onChange: (poster: string) => void
  /** 올리는 중에는 저장을 막아야 합니다 — 안 막으면 포스터 없이 저장됩니다 */
  onBusy?: (busy: boolean) => void
}) => {
  const fileRef = useRef<HTMLInputElement>(null)
  /** 고른 사진을 올라가기 전에 보여 주는 자리 */
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const [over, setOver] = useState(false)
  const shown = preview || poster

  const mark = (next: boolean) => {
    setBusy(next)
    onBusy?.(next)
  }

  /** 눌러서 고른 것과 끌어다 놓은 것이 같은 길로 올라갑니다 */
  const take = (file: File | undefined) => {
    if (!file || busy) return
    if (!file.type.startsWith('image/')) {
      setFailed('이미지 파일만 올릴 수 있습니다.')
      return
    }
    setPreview(URL.createObjectURL(file))
    setFailed('')
    mark(true)
    void uploadPoster(file)
      .then((url) => {
        setPreview('')
        onChange(url)
      })
      .catch((err) => {
        // 미리 보기도 지웁니다. 남겨 두면 올라간 줄 알고 저장을
        // 누르는데, 공연에는 안 붙습니다.
        setPreview('')
        setFailed(posterFailMessage(err))
      })
      .finally(() => mark(false))
  }

  return (
    <div
      className={`pposter${over ? ' pposter--over' : ''}`}
      // 컴퓨터에서는 파일을 끌어다 놓는 쪽이 빠릅니다
      onDragOver={(e) => {
        if (busy || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files?.[0])
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          // 같은 사진을 다시 고를 수 있어야 합니다 — 값을 비워 두지 않으면
          // 실패한 뒤 같은 파일을 골라도 onChange 가 안 옵니다
          e.target.value = ''
          take(file)
        }}
      />

      <button
        type="button"
        className={`lui-upload${shown ? ' lui-upload--filled' : ''}`}
        onClick={() => fileRef.current?.click()}
        disabled={busy}
      >
        {shown ? (
          <img className="lui-upload__preview" src={shown} alt="공연 포스터" />
        ) : (
          <>
            <span className="lui-upload__title">{f.upload.title}</span>
            <span className="lui-upload__sub">{f.upload.sub}</span>
          </>
        )}
      </button>

      {/* 올라간 포스터에는 바꾸는 길과 떼는 길이 둘 다 있어야 합니다.
          그림을 다시 누르면 바뀌기는 하지만, 그걸 아는 사람은 없습니다 */}
      {shown && (
        <div className="pposter__acts">
          <button
            type="button"
            className="pposter__act"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
          >
            {busy ? '올리는 중…' : '포스터 바꾸기'}
          </button>
          <button
            type="button"
            className="pposter__act pposter__act--off"
            onClick={() => {
              setPreview('')
              setFailed('')
              onChange('')
            }}
            disabled={busy}
          >
            삭제
          </button>
        </div>
      )}

      {failed && <p className="pposter__failed">{failed}</p>}
    </div>
  )
}

export default PosterPicker
