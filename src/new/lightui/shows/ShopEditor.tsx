import { useRef, useState } from 'react'
import { uploadPoster, posterFailMessage } from './myShows.ts'
import { KIND_LABEL, SHOP_MAX, type ShopItem, type ShopKind } from './extras.ts'
import './ShopEditor.css'

const newId = () => Math.random().toString(36).slice(2, 12)

const digitsOnly = (value: string, max: number) => {
  const n = Number(value.replace(/\D/g, '').slice(0, 7))
  return Math.min(n, max)
}

/**
 * 굿즈 · 음료를 적는 자리 — 그림 · 이름 · 가격 · 수량.
 *
 * 「공연 만들기」 와 「굿즈 · 음료 · 앵콜 투표」 가 같이 씁니다. 여기서는 목록만
 * 고치고, 저장은 부르는 화면이 합니다.
 */
const ShopEditor = ({
  items,
  onChange,
  onBusy,
}: {
  items: ShopItem[]
  onChange: (next: ShopItem[]) => void
  /** 그림을 올리는 중에는 저장을 막아야 합니다 — 안 막으면 그림 없이 저장됩니다 */
  onBusy?: (busy: boolean) => void
}) => {
  const fileRef = useRef<HTMLInputElement>(null)
  /** 지금 그림을 고르는 줄 */
  const pick = useRef('')
  const [uploading, setUploading] = useState('')
  const [failed, setFailed] = useState('')

  const patch = (id: string, change: Partial<ShopItem>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...change } : item)))

  const add = (kind: ShopKind) =>
    onChange([...items, { id: newId(), kind, name: '', price: 0, stock: null, image: '' }])

  const full = items.length >= SHOP_MAX

  return (
    <div className="shopedit">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          const id = pick.current
          if (!file || !id) return
          setFailed('')
          setUploading(id)
          onBusy?.(true)
          void uploadPoster(file)
            .then((url) => patch(id, { image: url }))
            .catch((err) => setFailed(posterFailMessage(err).replace(/포스터/g, '사진')))
            .finally(() => {
              setUploading('')
              onBusy?.(false)
            })
        }}
      />

      {items.map((item) => (
        <div key={item.id} className="lui-card shopedit__row">
          <button
            type="button"
            className="shopedit__photo"
            disabled={uploading !== ''}
            aria-label={`${item.name || KIND_LABEL[item.kind]} 사진 ${item.image ? '바꾸기' : '올리기'}`}
            onClick={() => {
              pick.current = item.id
              fileRef.current?.click()
            }}
          >
            {item.image ? (
              <img src={item.image} alt="" />
            ) : (
              <span>{uploading === item.id ? '올리는 중' : '사진'}</span>
            )}
          </button>

          <div className="shopedit__fields">
            <div className="shopedit__top">
              <span className="lui-pill lui-pill--soft">{KIND_LABEL[item.kind]}</span>
              <button
                type="button"
                className="shopedit__remove"
                onClick={() => onChange(items.filter((x) => x.id !== item.id))}
              >
                빼기
              </button>
            </div>
            <input
              className="lui-input"
              value={item.name}
              onChange={(e) => patch(item.id, { name: e.target.value.slice(0, 40) })}
              placeholder={item.kind === 'drink' ? '예) 생맥주' : '예) 티셔츠'}
              aria-label="이름"
            />
            <div className="shopedit__pair">
              <label className="shopedit__num">
                <span>가격</span>
                <input
                  className="lui-input"
                  inputMode="numeric"
                  value={item.price > 0 ? String(item.price) : ''}
                  onChange={(e) => patch(item.id, { price: digitsOnly(e.target.value, 1_000_000) })}
                  placeholder="0"
                />
                <em>원</em>
              </label>
              <label className="shopedit__num">
                <span>수량</span>
                <input
                  className="lui-input"
                  inputMode="numeric"
                  value={item.stock === null ? '' : String(item.stock)}
                  onChange={(e) =>
                    patch(item.id, {
                      stock: e.target.value.replace(/\D/g, '') === '' ? null : digitsOnly(e.target.value, 100_000),
                    })
                  }
                  placeholder="-"
                />
                <em>개</em>
              </label>
            </div>
          </div>
        </div>
      ))}

      {failed && <p className="shopedit__failed">{failed}</p>}

      {!full && (
        <div className="shopedit__add">
          <button type="button" className="shopedit__addbtn" onClick={() => add('goods')}>
            + 굿즈
          </button>
          <button type="button" className="shopedit__addbtn" onClick={() => add('drink')}>
            + 음료
          </button>
        </div>
      )}
      <p className="shopedit__hint">
        {full
          ? `${SHOP_MAX}개까지 등록됩니다.`
          : '수량을 비워 두시면 관객 화면에 수량이 표시되지 않습니다. 이름이 없는 줄은 저장되지 않습니다.'}
      </p>
    </div>
  )
}

export default ShopEditor
