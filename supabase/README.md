# 슈퍼베이스로 옮기기

파이어스토어에서 슈퍼베이스(포스트그레스)로 데이터베이스를 옮깁니다.

**아직 안 켰습니다.** 코드는 다 들어가 있고, 환경 변수를 넣고 스위치를
켜면 돕니다. 지금은 `DB_BACKEND` 가 없어서 전과 똑같이 파이어스토어를
씁니다.

---

## 어떻게 옮기는가

서버는 파이어스토어 모양으로 7,975줄입니다. 부르는 자리를 전부 고쳐
쓰면 오래 걸리고, 한 군데만 틀려도 운영에서 조용히 빕니다.

그래서 **모양을 그대로 두고 밑을 바꿨습니다.**

```
서버 23개 파일 ──→ getAdminDb() ──┬──→ 파이어스토어 (지금)
  (한 줄도 안 바뀜)                └──→ 슈퍼베이스  (DB_BACKEND=supabase)
```

[`server/lib/supabaseDb.js`](../server/lib/supabaseDb.js) 가 포스트그레스를
파이어스토어처럼 보이게 합니다. 실제로 쓰는 API 가 좁아서 가능했습니다.
세어 봤습니다:

| | 횟수 | | 횟수 |
|---|---|---|---|
| `collection`/`get` | 158 | `update` | 18 |
| `doc` | 110 | `runTransaction` | 14 |
| `set` | 82 | `limit` | 9 |
| `where` | 37 | `batch` | 9 |
| `delete` | 25 | `add` | 7 |

하위 모음 없음. `where` 는 `==` 서른다섯, `array-contains` 둘.

`supabase-js` 가 아니라 `pg` 를 씁니다. supabase-js 는 REST 라
트랜잭션이 안 되는데, 우리는 열네 군데서 씁니다 — 예매 자리 세기처럼
둘이 동시에 들어오면 틀려지는 자리들입니다.

### 표 모양

모음 하나가 `id` + `data jsonb` 한 쌍입니다. 통짜 jsonb 로만 두면
포스트그레스를 쓰는 뜻이 없으므로, 실제로 거르는 칸만 **생성 칸**으로
꺼내 지수를 겁니다. 값은 여전히 jsonb 하나에만 있어서 둘이 어긋날 수가
없습니다.

나중에 제대로 된 칸으로 펴고 싶으면 그때 해도 됩니다. 지금 한꺼번에
하면 옮기기와 다시 짜기가 섞여서, 뭐가 터졌는지 알 수가 없습니다.

---

## 순서

### 1. 프로젝트 만들기 — **사용자**

https://supabase.com/dashboard → New project

- 지역: **Northeast Asia (Seoul)**
- 데이터베이스 비밀번호는 적어 두세요. 다시 안 보여 줍니다

> 지난 11월에 만든 스키마가 git 기록에 있습니다 (`57e6cf7`, `32acd9c`).
> **베끼지 마세요.** 그건 지금 없는 `src/bandy` 용이고, 지금 쓰는 모음
> 중 여섯 개가 빠져 있습니다. 남아 있을지 모르는 시험 줄이 그대로
> 운영 데이터가 되는 것도 문제입니다.

### 2. 표 만들기

대시보드 → SQL Editor 에 [`migrations/20261212000000_bandy_schema.sql`](migrations/20261212000000_bandy_schema.sql)
를 통째로 붙여 넣고 돌립니다.

표 열여섯 개가 생기고 전부 RLS 로 잠깁니다. 서버는 service_role 로
붙어서 지나가고, anon 키로 붙는 쪽은 아무것도 못 봅니다 — 그게
맞습니다. 브라우저는 우리 API 만 부릅니다.

### 3. 시험을 진짜 포스트그레스에 돌리기

**여기가 중요합니다.** 어댑터가 「파이어스토어처럼 움직인다」는 말은
돌려 봐야 참입니다. merge 가 얕은지, update 가 없는 문서에 던지는지,
트랜잭션이 정말 되돌아가는지는 읽어서는 모릅니다.

```bash
SUPABASE_DB_URL='postgresql://…' npm run test:club-join:supabase
```

파이어스토어로 돌리는 것과 **똑같은 시험 파일**입니다. 전부 통과하면
어댑터가 맞게 움직이는 것입니다.

> 빈 데이터베이스에만 돌리세요. 시작할 때 표를 비웁니다.
> 2번에서 만든 그 데이터베이스에 바로 돌려도 됩니다 — 아직 비어 있으니까요.

### 4. 데이터 옮기기

```bash
npm run db:migrate -- --dry
```

먼저 세어만 봅니다. 수가 맞으면:

```bash
npm run db:migrate
```

몇 번을 돌려도 같은 결과입니다. 파이어스토어는 아무것도 안 지웁니다.

`onlineUsers` 는 안 옮깁니다 — 문서 이름이 전화번호인 옛 기능의
찌꺼기입니다.

### 5. 스위치 켜기

Vercel → Settings → Environment Variables

| 이름 | 값 |
|---|---|
| `DB_BACKEND` | `supabase` |
| `SUPABASE_DB_URL` | Connection string (**Session pooler**) |

`SUPABASE_DB_URL` 은 대시보드 → Settings → Database → Connection string
→ **Session pooler** 에 있습니다. Transaction pooler 는 쓰지 마세요 —
준비된 문장을 못 써서 `pg` 가 어긋납니다.

넣은 뒤 **재배포해야** 읽습니다.

### 6. 확인

```bash
curl -s -X POST https://www.hibandy.com/api/clubs \
  -H 'Content-Type: application/json' \
  -d '{"action":"get","clubId":"광운대학교-노을"}'
```

노을이 그대로 나오면 옮겨진 것입니다.

---

## 되돌리기

Vercel 에서 `DB_BACKEND` 를 지우고 재배포하면 끝입니다. 파이어스토어
데이터는 그대로 있습니다.

되돌아갈 길을 없애고 옮기면 뭔가 틀어졌을 때 할 수 있는 게 없습니다.
한동안은 양쪽을 다 두세요.

---

## 아직 안 한 것

- **동시 요청 재 보기.** 어댑터는 트랜잭션에서 읽은 문서를 잠그고
  (`pg_advisory_xact_lock`), 교착이면 다섯 번까지 다시 돌립니다. 이것은
  가짜 연결로만 확인했습니다. 빈 시험용 프로젝트에서
  `npm run test:club-join:supabase` 를 돌려 「예매가 몰릴 때」 절(마흔 명이
  서른 자리에 한꺼번에)이 통과하는지 봐야 합니다
- **연결 수.** 함수 하나가 연결을 셋까지 씁니다(`SUPABASE_POOL_MAX`).
  Session pooler 의 Pool size 와 같이 재서 맞춥니다
- **칸 펴기.** 지금은 jsonb 입니다. 거르는 칸에는 어댑터가 쓰는 모양
  그대로(`data -> '칸'`) 색인을 겁니다
  (`20261213000000_missing_tables_and_match_index.sql`). 제대로 된 칸과
  외래 키로 펴는 것은 옮기고 나서 따로
