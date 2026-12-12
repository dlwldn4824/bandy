# 문자 중계 서버

밴디가 보내는 문자(예매 알림, 전화번호 인증번호)가 솔라피에 닿으려면 이 서버를
거쳐야 합니다.

## 왜 필요한가

솔라피는 문자 발송 권한이 있는 키를 **직접 지정한 고정 IP** 에서만 받습니다.
「모든 IP 허용」 도, 클라우드 공급사 대역도 안 됩니다
([API Key 권한](https://solapi.com/developers/api/authority), 2026-11-25 수정).
2026년 12월 14일 뒤에 만든 키는 국외 IP 에서도 못 보냅니다
([공지](https://solapi.com/notices/post-a5fh2t)).

밴디 서버는 버셀에서 돌고, 버셀 함수에는 고정 IP 가 없습니다. 그래서 **국내에
고정 IP 가 있는 작은 서버 한 대**를 두고, 밴디가 솔라피 대신 거기로 보냅니다.

```
밴디(버셀) ──HTTPS──▶ 중계 서버(고정 IP) ──HTTPS──▶ 솔라피
```

- 솔라피 키는 이 서버에 없습니다. 서명은 밴디 서버가 합니다
- 이 서버가 넘겨주는 길은 문자 보내는 주소 둘뿐입니다. 나머지는 404 입니다
- 로그에 전화번호와 문자 내용을 남기지 않습니다

중계 서버가 없거나 죽어도 예매 · 입금 확인 · 취소는 그대로 됩니다. 문자만 안 갑니다.

## 설치 — 다섯 단계

### 1. 서버 한 대 빌리기

조건은 넷입니다.

- **국내 리전** (서울 등). 해외 리전은 솔라피가 막습니다
- **고정 공인 IPv4** 하나. 껐다 켜도 안 바뀌어야 합니다
- **우분투 24.04**
- 가장 작은 사양이면 됩니다 (메모리 512MB 로 충분)

방화벽에서 **80 번과 443 번 포트**를 열어 둡니다 (HTTPS 인증서를 받는 데 둘 다 씁니다).

### 2. 도메인 연결하기

`hibandy.com` 의 DNS 는 가비아에 있습니다. 가비아의 DNS 설정에 한 줄 더합니다.

| 타입 | 호스트 | 값 |
|---|---|---|
| A | `relay` | 서버의 고정 IP |

몇 분 뒤 `relay.hibandy.com` 이 그 서버를 가리킵니다.

### 3. 서버에서 한 줄 돌리기

서버에 접속해 이것을 돌립니다.

```bash
curl -fsSL https://raw.githubusercontent.com/dlwldn4824/bandy/main/relay/setup.sh | sudo bash -s -- relay.hibandy.com
```

끝나면 화면에 셋이 나옵니다: **서버 IP**, `SMS_RELAY_URL`, `SMS_RELAY_SECRET`.

### 4. 솔라피에서 키 만들기

콘솔의 API Key 만들기 화면에서:

- **권한**: 문자(SMS)와 장문(LMS) **발송 둘만** 고릅니다. 나머지는 필요 없습니다
- **허용 대상**: 「IP 직접 입력」 에 3번에서 나온 서버 IP 를 넣습니다
  (키 만들기 화면에 「클라우드의 고정 IP(Elastic IP, NAT 등)는 'IP 직접 입력'에
  등록하세요」 라고 적혀 있습니다. 12일에 화면에서 확인했습니다)
- **만료 기간**: 「만료일 없음」. 기본값은 90일이고, 지나면 문자가 멈춥니다
- 만들면 나오는 API Key 와 API Secret 을 복사해 둡니다 (Secret 은 이때만 보입니다)

### 5. 버셀에 값 다섯 개 넣기

프로젝트 → Settings → Environment Variables (Production)

| Key | Value |
|---|---|
| `SOLAPI_API_KEY` | 솔라피 API Key |
| `SOLAPI_API_SECRET` | 솔라피 API Secret |
| `SOLAPI_SENDER` | 등록한 발신번호, 숫자만 |
| `SMS_RELAY_URL` | `https://relay.hibandy.com` |
| `SMS_RELAY_SECRET` | 3번에서 나온 값 |

넣은 뒤 다시 배포해야 읽힙니다.

## 잘 도는지 보기

```bash
curl https://relay.hibandy.com/health        # {"ok":true} 가 나오면 주소와 인증서가 된 것
sudo systemctl status sms-relay              # 서버가 떠 있는지
sudo journalctl -u sms-relay -n 20           # 최근 요청 (시각 · 길 · 응답 코드만)
```

로그의 응답 코드 읽는 법:

| 코드 | 뜻 |
|---|---|
| 200 | 솔라피가 받았습니다 |
| 404 | 비밀값이 틀렸거나 문자 보내는 길이 아닙니다. 버셀의 `SMS_RELAY_SECRET` 을 확인하세요 |
| 401 · 403 | 솔라피가 거절했습니다. 키 · 권한 · 허용 IP 를 확인하세요 |
| 502 | 이 서버가 솔라피에 못 닿았습니다 |

## 확인하지 못한 것

- **이 설치 스크립트는 실제 우분투 서버에서 돌려 보지 못했습니다.** 문법 검사만
  통과했습니다. 중계 서버 파일 자체는 가짜 솔라피를 세워 놓고 시험했습니다
  (`scripts/club-join/test.mjs` 24번 묶음)
