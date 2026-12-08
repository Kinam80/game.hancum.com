# 🕹️ 추억의 오락실 — game.hancum.com

동네 문방구 오락실 감성 그대로, 브라우저에서 바로 즐기는 오락실입니다.
게임은 **게임 폴더 하나 + `games.json` 한 줄**이면 대문에 자동으로 나타나고,
점수는 사무실 서버(`api.hancum.com`)의 랭킹에 저장됩니다.

- 대문: <https://game.hancum.com>
- 랭킹/방명록 API: <https://api.hancum.com/api/arcade/health>
- 정적 사이트: GitHub Pages (`main` 브랜치 루트) — **빌드 도구 없음**, HTML/JS 를 그대로 올리면 바로 배포됩니다.

---

## 1. 3분 만에 새 게임 추가하기

```
① games/내게임/index.html   ← 게임 HTML 한 개 (CSS·JS 를 안에 넣어도 되고 옆에 둬도 됩니다)
② games.json 에 항목 한 개   ← 아래 형식 그대로 복사해서 값만 바꾸기
③ 저장(커밋) → 잠시 뒤 game.hancum.com 새로고침
```

### `games.json` 형식

```json
{
  "games": [
    {
      "slug": "my-game",            // 게임 폴더 이름과 똑같이! (영문 소문자·숫자·하이픈만)
      "title": "내가 만든 게임",      // 대문에 보이는 이름
      "emoji": "🎯",                // 썸네일 대신 쓸 이모지
      "genre": "슈팅",              // 장르 (자유롭게)
      "maker": "사촌",              // 만든 사람
      "description": "한 줄 소개입니다.",
      "scoreLabel": "점"
    }
  ]
}
```

- `slug` 는 **폴더 이름과 같아야** 합니다. `games/my-game/index.html` ↔ `"slug": "my-game"`
- 목록에 없으면 대문에 안 나옵니다. 순서는 `games` 배열 순서 그대로입니다.
- `thumbnail` 에 이미지 경로(예: `games/my-game/thumb.png`)를 넣으면 이모지 대신 그림이 나옵니다.

---

## 2. 점수·랭킹 붙이기 (한 줄이면 끝)

게임 HTML 의 `</body>` 앞에 두 줄만 넣으세요.

```html
<script src="../../assets/js/arcade-sdk.js"></script>
<script>
  // 게임이 끝났을 때 — 이름 묻기 + 점수 저장 + 이 게임 TOP 10 표시가 한 번에 됩니다.
  ArcadeSDK.gameOver(score, { onRestart: startGame });
</script>
```

| 함수 | 설명 |
| --- | --- |
| `ArcadeSDK.gameOver(score, options)` | **가장 쉬운 방법.** 결과 창(이름 입력 → 저장 → 랭킹)을 띄웁니다. `options.onRestart` 를 주면 [다시 하기] 버튼이 생깁니다. |
| `ArcadeSDK.submitScore(gameId, playerName, score)` | 직접 저장. `{ rank, total, personal_best, is_personal_best, top }` 를 돌려줍니다. |
| `ArcadeSDK.getScores(gameId, limit)` | 이 게임 TOP 랭킹 |
| `ArcadeSDK.getBest(gameId)` | 이 게임 1위 기록 (게임 화면에 "최고 점수" 표시용) |
| `ArcadeSDK.getPlayerName()` / `setPlayerName(name)` | 마지막에 쓴 이름 기억하기 |
| `ArcadeSDK.getGuestbook()` / `postGuestbook(name, message)` | 방명록 |

- `gameId` 는 자동으로 `games/내게임/` 경로에서 읽습니다. 폴더 밖에 두면 `ArcadeSDK.init({ gameId: "my-game" })` 로 지정하세요.
- 서버가 잠깐 꺼져 있어도 점수는 브라우저에 쌓였다가 다음 접속 때 자동으로 다시 보내집니다.
- 인터넷이 안 되면 결과 창에 "저장하지 못했어요"만 뜨고 게임은 그대로 돌아갑니다.

### 개발할 때 (내 PC 에서 미리 보기)

```bash
# 이 폴더에서
python -m http.server 5173
# 브라우저에서 http://localhost:5173
```

`localhost` 에서 열면 SDK 가 자동으로 `http://127.0.0.1:8000`(내 PC 서버)을 봅니다.
서버 없이 대문만 보고 싶다면 그대로 두면 됩니다 — 랭킹만 "연결 안 됨"으로 표시됩니다.

---

## 3. 폴더 규칙

```
game.hancum.com/
├── index.html              대문 (게임기 진열·랭킹·방명록) — 보통 건드릴 일 없음
├── games.json              게임 목록 ★ 새 게임마다 여기에 한 줄 추가
├── CNAME                   game.hancum.com (지우지 마세요!)
├── assets/
│   ├── css/arcade.css      대문 스타일
│   └── js/
│       ├── arcade.js       대문 동작 (games.json 읽기·랭킹·방명록)
│       └── arcade-sdk.js   ★ 게임들이 쓰는 공용 SDK
└── games/
    ├── _template/          새 게임 시작용 복사본 (대문에는 안 나옴)
    ├── sample-brick/       예시 ① 벽돌깨기 (canvas)
    └── sample-mole/        예시 ② 두더지 잡기 (DOM)
```

**내 게임은 `games/내게임/` 안에서만** 만들면 됩니다. 다른 사람 게임 폴더나 대문 파일은 건드리지 마세요.

---

## 4. 서버 API (참고)

| 메서드 | 주소 | 설명 |
| --- | --- | --- |
| GET | `/api/arcade/health` | 서버·기록 수 상태 |
| GET | `/api/arcade/scores?game_id=my-game&limit=20` | 게임별 TOP 랭킹 (이름당 최고 점수 1개) |
| POST | `/api/arcade/scores` | `{ game_id, player_name, score }` 저장 → 순위 반환 |
| GET | `/api/arcade/best?game_ids=a,b,c` | 여러 게임 1위 기록 한 번에 |
| GET | `/api/arcade/guestbook?limit=30` | 방명록 읽기 |
| POST | `/api/arcade/guestbook` | `{ name, message }` 한 줄 남기기 |

- 이름 16자, 방명록 80자까지. 욕설은 `***` 로 가려지고 링크가 들어간 방명록은 거절됩니다.
- 같은 사람이 1분에 점수 20번·방명록 5번까지 보낼 수 있습니다(스팸 방지).

---

## 5. 처음 배포할 때 (관리자용)

1. GitHub → `Kinam80/game.hancum.com` → **Settings → Pages** → Source **Deploy from a branch** / Branch **main** / **/(root)** 저장
2. Cloudflare DNS 에 `game` **CNAME → `kinam80.github.io`** (프록시 **DNS only**, 회색 구름)
3. 몇 분 뒤 <https://game.hancum.com> 접속 → 대문이 뜨면 끝

---

© 2026 추억의 오락실 · hancum.com
