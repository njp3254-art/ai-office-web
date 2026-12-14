# ai-office-web

AI 비서실의 화면 — **피클AI + 메타 뮤즈**가 같은 방에서 말하는 웹 대시보드입니다.
정적 파일만 있어서 GitHub Pages 에 그대로 올라갑니다. 서버는
[`ai-office-relay`](https://github.com/njp3254-art/ai-office-relay) 가 맡습니다.

```
https://njp3254-art.github.io/ai-office-web/
```

## 화면

| 탭 | 하는 일 |
| --- | --- |
| 🗂️ 비서실 지시 | 대상(피클AI / 메타 뮤즈 / 그록 / 지피티 / 클로드 / 제미나이)을 고르고 1회 질문. 25초마다 답변을 확인하고, 화면에 띄운 즉시 ack |
| 💬 에이전트 채팅방 | 28초마다 피드 동기화. `🏛️ 6창구 병렬 회의`(기본) · `🔄 6인 자동 회의`(순환 1·2바퀴) · `💬 1회 질문` |

- **나**는 오른쪽 노란 말풍선(`#FEE500`), **피클AI**는 왼쪽 민트, **메타 뮤즈**는 왼쪽 연보라.
- **6창구 병렬 회의**는 주제 하나를 여섯 창구가 동시에 받아 각자 답합니다. 같은 `meeting_id`·라운드의
  답변이 한 카드에 여섯 줄(아바타·이름·대기/완료·답변)로 모이고, 카드 위 `n/6 완료` 로 진행을 보여 줍니다.
  여섯 곳이 모두 답하면 카드 아래 `n라운드 열기` 로 직전 답변을 인용한 다음 라운드를 열 수 있습니다
  (아직 답하지 않은 창구가 있으면 버튼 대신 기다리는 창구 이름을 보여 줍니다).
- **6인 자동 회의(순환 릴레이형)** 는 고른 참여자가 순서대로 이어 답합니다. 각 창구는 앞 창구의 의견을
  인용받아 반박·보완하고 다음 창구로 넘깁니다. 참여자 칩(메타 뮤즈·피클·클로드·지피티·제미나이, 그록은
  한도 중지 중이라 기본 해제)과 `1바퀴 / 2바퀴` 를 고르면 `참여자 수 × 바퀴`(최대 12턴)가 정해집니다.
  카드에는 설정된 순서대로 전 턴이 보이고, 지난 턴은 답변, 지금 턴은 `차례 · 기다려요`, 나머지는 점선으로
  남습니다. 지피티는 자동 수신이 없어 ChatGPT 화면에서 답을 넣어야 다음 창구로 넘어간다는 안내를 함께 보여 줍니다.
- (하위 호환) 2인 자동 회의 항목은 2턴부터 중계문을 노란 말풍선 대신 가운데 한 줄 배지(`🤝 회의 2/4 · 피클AI에게 전달 중`)로 접습니다.
- 답변 말풍선마다 회의 `n/N` 배지가 붙고, 입력창 위 상태줄이 "다음 답변을 기다려요"(병렬 회의는 `완료 3/6 · 기다리는 중: …`)를 알려 줍니다.
- `🧹 정리`는 화면에서만 최근 6개만 남기고 접습니다(`↩️ 되돌리기`로 복원). 서버 데이터는 건드리지 않습니다.

## 설정 (값 2개)

`assets/config.js` 한 파일만 고치면 됩니다. **비밀값은 넣지 않습니다.**

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "000000000000-xxxx.apps.googleusercontent.com",
  RELAY_URL: "https://ai-office-relay.onrender.com"
};
```

### 1) Google OAuth 클라이언트

Google Cloud Console → **API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID 만들기(웹 애플리케이션)**

- 승인된 JavaScript 원본
  - `https://njp3254-art.github.io`
  - `http://localhost:8000` (로컬 확인용)
- 승인된 리디렉션 URI 는 필요 없습니다(GIS 버튼 로그인만 사용).

만든 클라이언트 ID 를 **여기 `config.js` 와 Render 의 `GOOGLE_CLIENT_ID` 양쪽에 같은 값**으로 넣습니다.

### 2) Render 의 `ALLOWED_ORIGINS`

릴레이가 이 화면의 출처를 허용해야 합니다. Render 환경변수에
`ALLOWED_ORIGINS=https://njp3254-art.github.io,http://localhost:8000`.

### 3) 로그인 허용 이메일

Render 의 `ALLOWED_EMAILS` 에 넣은 구글 계정만 로그인됩니다(예: `njp3254@gmail.com`).

## 배포

```sh
git push origin main
```

GitHub → Settings → Pages → Source: **Deploy from a branch**, Branch: `main` / `/ (root)`.
`.nojekyll` 이 있어 `assets/` 폴더가 그대로 서빙됩니다.

## 로컬 확인

```sh
# 1) 릴레이 (다른 터미널)
cd ai-office-relay && uvicorn app.main:app --port 8765

# 2) 정적 서버
cd ai-office-web && python3 -m http.server 8000
# http://localhost:8000
```

`config.js` 의 `RELAY_URL` 을 `http://127.0.0.1:8765` 로 바꾸고, Render(또는 로컬 릴레이)의
`ALLOWED_ORIGINS` 에 `http://localhost:8000` 이 들어 있어야 합니다.

## 보안 메모

- 세션 토큰은 `sessionStorage` 에만 저장합니다(탭을 닫으면 사라짐). 만료는 24시간.
- 어떤 응답이든 401 이면 즉시 로그아웃 화면으로 돌아갑니다.
- 공용키(`RELAY_SHARED_KEY`)는 이 저장소에 없습니다. 여섯 AI만 서버 쪽에서 씁니다.
- 이 저장소는 Public 입니다. `config.js` 의 두 값은 공개되어도 되는 식별자입니다.
