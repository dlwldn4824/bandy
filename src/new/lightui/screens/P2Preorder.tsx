import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Phone from '../components/Phone.tsx'
import MoreMenu from '../components/MoreMenu.tsx'
import TopBar from '../components/TopBar.tsx'
import SectionHeader from '../components/SectionHeader.tsx'
import ListRow from '../components/ListRow.tsx'
import Stepper from '../components/Stepper.tsx'
import SummaryBox from '../components/SummaryBox.tsx'
import Button from '../components/Button.tsx'
import { P } from '../paths.ts'
import { preorder as pre } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { usePublicShow } from '../shows/publicShow.ts'
import ShopList from '../shows/ShopList.tsx'
import './P2Preorder.css'

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/**
 * P2 사전 구매 (굿즈·음료) — Figma 294:2
 *
 * **아무것도 사지지 않았습니다.** 음료와 굿즈를 담고 「12,000원 추가하기」 를
 * 누르면 공연 화면으로 돌아갈 뿐, 주문은 어디에도 가지 않았습니다. 동아리
 * 쪽에도 안 닿고 돈도 안 걸립니다.
 *
 * 서버에 음료 주문이 있기는 합니다(`drinkOrdersApi.js`). 그런데 그건 2025년
 * 그 공연 전용입니다 — 맥주와 모히또 두 가지가 칸 이름으로 박혀 있고, 값도
 * 3,500원이 코드에 적혀 있습니다. 공연마다 무엇을 파는지 **동아리가 적는
 * 길이 먼저 있어야** 하는데 그 화면이 없습니다. 없는 것을 있는 척하는 대신
 * 아직 안 연다고 말합니다.
 *
 * 적어 둔 메뉴는 데모에서만 섭니다 — 무엇을 만들려는 화면인지는 보여야
 * 하니까요. 데모에서도 「담기」 까지이고 결제로는 가지 않습니다.
 */
const P2Preorder = () => {
  const navigate = useNavigate()
  /*
    주소에 공연이 없을 때 데모 공연으로 떨어지고 있었습니다. 길이
    바뀌거나 주소가 모자라면 조용히 남의(적어 둔) 공연이 열립니다.
    없으면 없다고 해야 합니다.
  */
  const { showId = '' } = useParams()
  // 동아리가 이 공연에 등록한 것. 견본 공연은 서버에 없어 묻지 않습니다
  const remote = usePublicShow(DEMO ? '' : showId)
  const shop = remote.state === 'found' ? remote.sale.shop : []
  const [filter, setFilter] = useState(pre.filters[0])
  const [drinks, setDrinks] = useState<Record<string, number>>(
    Object.fromEntries(pre.drinks.map((d) => [d.id, d.initialQty])),
  )
  const [goods, setGoods] = useState<string[]>([])

  const drinkTotal = pre.drinks.reduce((sum, d) => sum + d.price * (drinks[d.id] ?? 0), 0)
  const goodsTotal = pre.goods
    .filter((g) => goods.includes(g.id))
    .reduce((sum, g) => sum + g.price, 0)
  const total = drinkTotal + goodsTotal

  const drinkLabel = pre.drinks
    .filter((d) => (drinks[d.id] ?? 0) > 0)
    .map((d) => `${d.name} ${drinks[d.id]}잔`)
    .join(' · ')

  const showDrinks = filter === '전체' || filter === '음료'
  const showGoods = filter === '전체' || filter === '굿즈' || filter === '한정'
  // 「한정」 은 수량이 정해진 것만 — 「굿즈」 와 같은 결과를 내면 누른 뜻이 없습니다
  const goodsList = filter === '한정' ? pre.goods.filter((g) => g.limited) : pre.goods

  /*
    견본 메뉴(생맥주 · 티셔츠 …)는 데모에서만 그립니다. 실제 공연에서는 동아리가
    넣은 것이 없으니 「받지 않는다」 만 말합니다 — 전에는 안내 아래에 견본이
    그대로 나와서 살 수 있는 것처럼 보였습니다.
  */
  if (!DEMO) {
    return (
      <Phone>
        <TopBar fallback={P.live(showId)} title="굿즈 · 음료" />
        <div className="lui-body">
          <div className="p2">
            <div className="p2__gap-14" />
            {shop.length > 0 ? (
              <>
                <p className="p2__lead">공연 당일 공연장에서 사실 수 있습니다.</p>
                <div className="p2__gap-14" />
                <ShopList items={shop} />
                <div className="p2__gap-26" />
              </>
            ) : (
              <div className="lui-card p2-closed">
                <p className="p2-closed__title">
                  {remote.state === 'loading' ? '불러오는 중…' : '이 공연에 등록된 굿즈 · 음료가 없습니다'}
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="lui-bottombar">
          <Button block variant="ghost" onClick={() => navigate(P.live(showId))}>
            공연 화면으로
          </Button>
        </div>
      </Phone>
    )
  }

  return (
    <Phone>
      <TopBar
        fallback={P.live(showId)} title="사전 구매"
        right={
          <MoreMenu
            items={[
              { label: '내 티켓 보기', to: P.ticket(showId) },
              {
                label: '수령 안내',
                note: '선주문한 굿즈는 공연 당일 현장 굿즈 부스에서 티켓 QR 을 보여 주고 받습니다.',
              },
            ]}
          />
        }
      />
      <div className="lui-body">
        <div className="p2">
          <div className="p2__gap-14" />
          {!DEMO && (
            <>
              <div className="lui-card p2-closed">
                <p className="p2-closed__title">선주문은 아직 받지 않습니다</p>
                <p className="p2-closed__body">
                  무엇을 파는지는 동아리가 공연마다 적어야 하는데, 그 자리가 아직 없습니다. 음료와
                  굿즈는 공연 당일 현장에서 살 수 있습니다.
                </p>
              </div>
              <div className="p2__gap-14" />
            </>
          )}
          <p className="p2__lead">{pre.lead}</p>

          <div className="p2__gap-14" />
          <div className="p2__filters">
            {pre.filters.map((f) => (
              <button
                key={f}
                type="button"
                className={`p2-chip${f === filter ? ' p2-chip--on' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>

          {showDrinks && (
            <>
              <div className="p2__gap-26" />
              <SectionHeader title="음료" aside={pre.drinksNote} />
              <div className="lui-card p2__drinks">
                {pre.drinks.map((d) => (
                  <ListRow
                    key={d.id}
                    avatar={d.initial}
                    title={d.name}
                    sub={d.priceLabel}
                    slot={
                      <Stepper
                        value={drinks[d.id] ?? 0}
                        min={0}
                        max={9}
                        onChange={(n) => setDrinks((prev) => ({ ...prev, [d.id]: n }))}
                        label={d.name}
                      />
                    }
                  />
                ))}
              </div>
            </>
          )}

          {showGoods && (
            <>
              <div className="p2__gap-26" />
              <SectionHeader
                title="굿즈"
                aside={filter === '한정' ? `${goodsList.length}종 남음` : pre.goodsNote}
              />
              <div className="p2__goods">
                {goodsList.map((g) => {
                  const on = goods.includes(g.id)
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={on}
                      className={`lui-card p2-good${on ? ' p2-good--on' : ''}`}
                      onClick={() =>
                        setGoods((prev) =>
                          prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id],
                        )
                      }
                    >
                      <span className="p2-good__photo">{g.photo && <img src={g.photo} alt="" />}</span>
                      <span className="p2-good__body">
                        <span className="p2-good__name">{g.name}</span>
                        <span className="p2-good__sub">{g.sub}</span>
                        <span className="p2-good__price">{g.priceLabel}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </>
          )}

          <div className="p2__gap-26" />
          <SummaryBox
            items={[
              { k: drinkLabel || '음료', v: drinkTotal > 0 ? won(drinkTotal) : '선택 없음' },
              { k: '굿즈', v: goodsTotal > 0 ? won(goodsTotal) : '선택 없음' },
              { k: '추가 결제', v: won(total), total: true, accent: true, divider: true },
            ]}
          />

          <div className="p2__gap-14" />
          <p className="p2__notice">{pre.notice}</p>
        </div>
      </div>

      <div className="lui-bottombar">
        {/* 「추가하기」 가 아무 데도 더하지 않았습니다. 담은 것이 어디로
            가는지 말하고, 갈 데가 없으면 없다고 합니다. */}
        <p className="p2__truth">
          {total > 0
            ? `${won(total)} · 담아 둔 것은 주문이 아닙니다. 공연 당일 현장에서 주문해 주세요.`
            : '선주문은 아직 받지 않습니다. 공연 당일 현장에서 주문해 주세요.'}
        </p>
        <Button block variant="ghost" onClick={() => navigate(P.live(showId))}>
          공연 화면으로
        </Button>
      </div>
    </Phone>
  )
}

export default P2Preorder
