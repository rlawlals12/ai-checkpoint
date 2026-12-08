# 🛡️ AI 검문소 — 팀 개발용 뼈대 (v0.1)

ChatGPT·Claude에 글·사진·문서를 **보내기 직전에** 개인정보를 검사하는 크롬 확장 프로그램의 **뼈대**예요.
파일 구조, 함수 이름, 데이터 모양, 할 일(TODO)만 정해 두었고, 내용은 각 담당이 채웁니다.

2주차 개발 계획 PPT 기준: 모듈 8개(7쪽), 위험도 3단계(3쪽), 역할 분담(14쪽).

## 지금 뼈대로 되는 것
- 크롬에 설치하면 ChatGPT·Claude에서 켜져요 (Console에 `[AI 검문소] 뼈대 켜짐`).
- **임시 규칙 하나(전화번호)**로 처음부터 끝까지 이어지는지 확인할 수 있어요:
  입력창에 `010-1234-5678` 입력 → Enter → 임시 확인 창 → "가린 채로 보내기" → `[전화1]`로 바뀌어 전송
- 나머지는 모두 빈 함수(TODO)예요.

## 역할과 파일

| 담당 | 모듈 (PPT 7쪽) | 파일 |
| --- | --- | --- |
| **A 신민혁** · 탐지·치환·복원 | ③ 탐지 · ④ 판정 · ⑥ 정화(글) · ⑦ 복원 | `src/detector.js`, `src/policy.js`, `src/masker.js`, `src/restorer.js`, `tests/detector.test.js` |
| **B 김지민** · 가로채기·사진 처리 | ① 수집 · ② 추출 · ⑥ 정화(사진) | `src/collector.js`, `src/adapters/*.js`, `src/image.js`, `offscreen/` |
| **C 이석희** · 뼈대·화면·연결 | ⑤ 확인 UI · 연결 | `src/ui.js`, `src/main.js`, `src/background.js`, `popup/`, `manifest.json` |
| W3에 정함 | ⑧ 감시 | `src/watcher.js` |
| 전원 | 공통 약속 | `src/types.js`, `docs/함수_설명서.md` |

## 폴더 구조
```
manifest.json          확장 설명서 (ChatGPT·Claude에서만 동작)
src/
  types.js             공통 약속: 위험도 3단계, Finding·Payload 모양
  adapters/            사이트별 입력창·보내기 버튼·답변 위치 (chatgpt.js, claude.js)
  collector.js         ① 보내기·첨부 가로채기
  image.js             ② 사진 검사(OCR 요청) · ⑥ 사진 가리기
  detector.js          ③ 개인정보 찾기 (규칙 목록)
  policy.js            ④ 위험도 3단계 + 이유 한 줄
  ui.js                ⑤ 확인 화면 (경고 창들)
  masker.js            ⑥ [전화1] 자리표시로 바꾸기 / 되돌리기
  restorer.js          ⑦ AI 답변 복원
  watcher.js           ⑧ 보호 꺼짐 감시 (W3)
  main.js              연결: ①→③→④→⑤→⑥ 순서로 이어 붙임
  background.js        메시지 중계
offscreen/             무거운 작업(OCR·문서)용 숨은 페이지
popup/                 툴바 아이콘 팝업
tests/                 단위 시험
docs/                  함수 설명서, 역할별 할 일
samples/               가짜 시험 파일만
```

## 설치 (개발자 모드)
1. `chrome://extensions` → 오른쪽 위 **개발자 모드** 켜기
2. **압축해제된 확장 프로그램을 로드합니다** → 이 폴더(`manifest.json`이 있는 곳) 선택
3. 파일을 고친 뒤에는 확장 카드의 새로고침(↻) + AI 사이트 탭 새로고침

## 시험
```
node tests/detector.test.js
```

## 규칙
- 실제 개인정보는 코드·시험·AI 도구 어디에도 넣지 않기 (가짜 샘플만)
- 외부 서버로 사용자 데이터를 보내는 코드 금지 (라이브러리도 확장 안에 넣어서 사용)
- 함수 모양(입력·출력)을 바꿀 때는 `docs/함수_설명서.md`를 같이 고치고 팀에 알리기
- 기능 하나 = 브랜치 하나 (`feature/이름`), Pull request로 합치기

## 참고
동작하는 예시 구현(v0.4)이 따로 있어요. 막히면 같은 이름의 함수를 참고하되, 각자 이해한 뒤 자기 코드로 작성해요.
