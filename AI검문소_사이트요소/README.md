# AI 검문소 — 팀 개발용 뼈대 (WXT) v0.1

ChatGPT·Claude에 보내기 전에 개인정보를 검사하고 가리는 크롬 확장 프로그램의 **뼈대**예요.
파일과 함수 이름, 입력·출력 모양만 정해 두고, 내용은 대부분 `TODO(A/B/C)`로 비워 뒀어요.
(2주차 PPT 7쪽: 함수 설명서 + 임시 함수를 먼저 공개해 3명이 동시에 개발)

지금 실제로 되는 것은 **전화번호 하나**뿐이에요: ChatGPT·Claude 입력창에 `010-1234-5678`을 쓰고 Enter → 임시 확인 창 → `[전화1]`로 바뀌어 전송.

## 처음 한 번 준비

1. **Node.js (LTS)** 설치: https://nodejs.org
2. 이 폴더에서 터미널(명령 프롬프트)을 열고:
   ```
   npm install
   ```

## 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 모드. 크롬이 확장이 켜진 채로 열리고, 코드를 저장하면 자동으로 다시 불러와요 |
| `npm run build` | 배포용으로 묶기 → `.output/chrome-mv3/` 폴더가 생겨요 |
| `npm run zip` | 제출·공유용 zip 만들기 → `.output/` 안에 생겨요 |
| `npm test` | 단위 시험 실행 (Vitest, `tests/` 폴더) |

**직접 크롬에 올려 보기:** `npm run build` → 크롬 주소창 `chrome://extensions` → 오른쪽 위 "개발자 모드" 켜기 → "압축해제된 확장 프로그램을 로드합니다" → `.output/chrome-mv3` 폴더 선택.
(이 폴더 자체를 고르면 안 돼요. WXT가 만든 `.output/chrome-mv3`를 골라야 해요.)

## 폴더 구조와 담당

```
AI검문소_뼈대_WXT/
├─ wxt.config.js           확장 이름·권한 (manifest는 WXT가 자동 생성)      C
├─ entrypoints/            크롬이 직접 실행하는 곳
│  ├─ content.js           AI 사이트 안에서 실행 → startPipeline()          C
│  ├─ background.js        메시지 중계, 오프스크린 문서 열기                C
│  ├─ offscreen/           OCR·문서 처리 (보이지 않는 페이지)               B
│  └─ popup/               확장 아이콘 눌렀을 때 창                        C
├─ src/                    실제 기능 (모듈)
│  ├─ types.js             공통 약속: 위험도 3단계, 데이터 모양             전원
│  ├─ adapters/            사이트 요소: chatgpt.js · claude.js · index.js      C
│  ├─ collector.js         ① 수집: 보내기·첨부 가로채기                    B
│  ├─ image.js             ② 추출 + ⑥ 사진 가리기                          B
│  ├─ detector.js          ③ 탐지: 정규식·체크섬                           A
│  ├─ policy.js            ④ 판정: 위험도·이유                             A
│  ├─ ui.js                ⑤ 확인 UI (Figma 디자인 적용)                    C
│  ├─ masker.js            ⑥ 글 가리기: [전화1] 자리표시                    A
│  ├─ restorer.js          ⑦ 답변 복원                                    A
│  ├─ watcher.js           ⑧ 보호 꺼짐 감시                               W3
│  └─ pipeline.js          ①~⑧을 순서대로 연결                            C
├─ public/lib/             Tesseract.js 등 라이브러리 (그대로 복사됨)        B
├─ tests/                  Vitest 단위 시험                               A
├─ docs/                   함수 설명서, 역할별 할 일
└─ samples/                가짜 정보로 만든 시험 파일만
```

할 일은 코드에서 `TODO(A)`, `TODO(B)`, `TODO(C)`로 검색하면 나와요. 자세한 목록은 `docs/역할별_할일.md`.

## 이전 뼈대(v0.1, WXT 이전)와 달라진 점

- 파일끼리 `globalThis.AIGate.…` 대신 `import` / `export`로 연결
- `manifest.json`을 직접 쓰지 않고 `wxt.config.js` + `entrypoints/`에서 자동 생성
- `src/main.js` → `src/pipeline.js`, `src/background.js` → `entrypoints/background.js`
- 시험: `node tests/…` → `npm test` (Vitest)
- 함수 이름: `collector.start` → `startCollector`, `restorer.start` → `startRestorer`, `watcher.start` → `startWatcher`

## 지킬 것

- **가짜 정보로만 시험**해요. 실제 개인정보·실제 신분증 사진은 쓰지 않아요. (확장이 잘못 동작하면 원본이 그대로 올라갈 수 있어요)
- 사용자 정보는 **밖으로 보내지 않아요.** 라이브러리와 언어 데이터는 `public/lib/`에 넣어 확장 안에 같이 묶고, 인터넷(CDN)에서 받아오지 않아요.
- `node_modules/`, `.output/`, `.wxt/`는 GitHub에 올리지 않아요 (`.gitignore`에 적혀 있음). 받은 사람은 `npm install`만 하면 돼요.
