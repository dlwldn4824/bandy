import { KIND_LABEL, won, type ShopItem, type ShopKind } from './extras.ts'
import './ShopList.css'

/**
 * 관객이 보는 굿즈 · 음료 — 동아리가 그 공연에 등록한 것 그대로.
 *
 * 보여 주기까지입니다. 여기서 주문이나 결제를 받지 않아서 누르는 것을 두지
 * 않습니다.
 */
const ShopList = ({ items }: { items: ShopItem[] }) => {
  const groups = (['goods', 'drink'] as ShopKind[])
    .map((kind) => ({ kind, rows: items.filter((item) => item.kind === kind) }))
    .filter((group) => group.rows.length > 0)

  return (
    <div className="shoplist">
      {groups.map((group) => (
        <div key={group.kind} className="shoplist__group">
          {groups.length > 1 && <p className="shoplist__kind">{KIND_LABEL[group.kind]}</p>}
          <div className="shoplist__grid">
            {group.rows.map((item) => (
              <div key={item.id} className="lui-card shoplist__item">
                <span className="shoplist__photo">
                  {item.image ? <img src={item.image} alt="" /> : <span>{KIND_LABEL[item.kind]}</span>}
                </span>
                <span className="shoplist__name">{item.name}</span>
                <span className="shoplist__price">{won(item.price)}</span>
                {item.stock !== null && (
                  <span className="shoplist__stock">{item.stock > 0 ? `${item.stock}개 준비` : '품절'}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export default ShopList
