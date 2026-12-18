import { useState } from 'react'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { KIND_LABEL, won, type ShopItem, type ShopKind } from './extras.ts'
import './ShopList.css'

const stockText = (stock: number) => (stock > 0 ? `재고 ${stock}개` : '품절')

/**
 * 관객이 보는 굿즈 · 음료 — 동아리가 그 공연에 등록한 것 그대로.
 *
 * 누르면 사진을 자르지 않고 크게 보여 줍니다. 주문이나 결제는 여기서 받지 않습니다.
 * `limit` 을 주면 그만큼만 보이고 나머지는 「전체 보기」 로 폅니다.
 * `onBuy` 는 이미 예매한 사람에게만 줍니다 — 추가 구매 화면으로 보내는 버튼이 생깁니다.
 */
const ShopList = ({ items, limit, onBuy }: { items: ShopItem[]; limit?: number; onBuy?: () => void }) => {
  const [all, setAll] = useState(false)
  const [picked, setPicked] = useState<ShopItem | null>(null)

  const kinds: ShopKind[] = ['goods', 'drink']
  const ordered = kinds.flatMap((kind) => items.filter((item) => item.kind === kind))
  const long = limit !== undefined && ordered.length > limit
  const shown = long && !all ? ordered.slice(0, limit) : ordered
  const mixed = new Set(items.map((item) => item.kind)).size > 1
  const groups = kinds
    .map((kind) => ({ kind, rows: shown.filter((item) => item.kind === kind) }))
    .filter((group) => group.rows.length > 0)

  return (
    <div className="shoplist">
      {groups.map((group) => (
        <div key={group.kind} className="shoplist__group">
          {mixed && <p className="shoplist__kind">{KIND_LABEL[group.kind]}</p>}
          <div className="shoplist__grid">
            {group.rows.map((item) => (
              <button
                key={item.id}
                type="button"
                className="lui-card shoplist__item"
                aria-haspopup="dialog"
                onClick={() => setPicked(item)}
              >
                <span className="shoplist__photo">
                  {item.image ? <img src={item.image} alt="" /> : <span>{KIND_LABEL[item.kind]}</span>}
                </span>
                <span className="shoplist__name">{item.name}</span>
                <span className="shoplist__price">{won(item.price)}</span>
                {item.stock !== null && <span className="shoplist__stock">{stockText(item.stock)}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}

      {long && (
        <Button block size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `굿즈 · 음료 ${ordered.length}개 전체 보기`}
        </Button>
      )}

      {onBuy && (
        <Button block variant="ghost" onClick={onBuy}>
          굿즈 · 음료 추가 구매
        </Button>
      )}

      <Sheet open={picked !== null} title={picked?.name} onClose={() => setPicked(null)} popup>
        {picked && (
          <div className="shopdetail">
            {picked.image && <img className="shopdetail__photo" src={picked.image} alt={`${picked.name} 사진`} />}
            <div className="shopdetail__facts">
              <span className="shopdetail__price">{won(picked.price)}</span>
              {picked.stock !== null && <span className="shoplist__stock">{stockText(picked.stock)}</span>}
            </div>
            {onBuy && (
              <Button block disabled={picked.stock === 0} onClick={onBuy}>
                추가 구매하기
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </div>
  )
}

export default ShopList
