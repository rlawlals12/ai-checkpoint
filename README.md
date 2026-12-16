# 🛡️ AI 검문소 v0.4 (WXT)

AI를 쓸 때 나가는 개인정보와 들어오는 위험을 검사하는 Chrome 확장 프로그램입니다.
ChatGPT·Claude에 **글·사진·문서를 보내기 직전에** 개인정보와 비밀키, 숨은 명령을 찾아 가려줍니다.
모든 검사는 브라우저 안에서만 이뤄지고, 외부 서버로 아무것도 보내지 않습니다.

v0.4 완성본을 **WXT 구조로 옮긴 버전**입니다. 기능·화면(UI)은 v0.4와 같고, 파일 위치와 연결 방식, 실행 방법만 바뀌었습니다.

## 핵심 원칙

- 모든 검사는 브라우저 안에서만 처리 (외부로 보내는 정보 0건)
- 원문·이미지를 저장하지 않음
- 최소 권한, 검사 실패 시 반드시 알림

## 주요 기능

- **Must:** 가로채기, 탐지, OCR·가림·GPS 제거, 3단계 판정, 검문 화면, 치환·복원, 보호 꺼짐 알림
- **Should:** Gemini, 문서(PDF·엑셀·Word·PPT·hwpx), 비밀키, 숨은 글자, 위험 명령, 확장 점검

v0.4에 들어간 것: Must 전부 + 문서, 비밀키, 숨은 글자.
아직 안 된 것: Gemini, 위험 명령(AI 답변 쪽 검사), 확장 점검.

## 기술 스택

Chrome 확장(Manifest V3) · JavaScript · WXT · tesseract.js · pdf.js · pdf-lib · JSZip · Canvas API · Vitest · Playwright(Python, 브라우저 시험)

## 처음 한 번 준비

1. **Node.js 22.12 이상** 설치: https://nodejs.org (Vitest·WXT가 22.12 미만에서는 동작하지 않아요)
2. `git clone <레포 주소>` 후 이 폴더에서 `npm install`

## 실행 · 빌드 · 시험

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 모드. 확장이 켜진 크롬이 열리고, 코드를 저장하면 자동으로 다시 불러와요 |
| `npm run build` | 배포용으로 묶기 → `.output/chrome-mv3/` |
| `npm run zip` | 제출·공유용 zip → `.output/` 안에 생겨요 |
| `npm test` | 탐지기 단위 시험 + 속도 시험 (Vitest) |
| `npm run eval` | 합성 문장 약 1,200개로 정밀도·재현율·속도 평가 (`-- --out docs/eval-result.md`로 저장) |

**크롬에 직접 올리기:** `npm run build` → `chrome://extensions` → **개발자 모드** 켜기 → **압축해제된 확장 프로그램을 로드합니다** → `.output/chrome-mv3` 폴더 선택.
(이 폴더 자체가 아니라 빌드로 만들어진 `.output/chrome-mv3`를 골라야 해요.)
툴바의 🛡️ 아이콘 → **데모 페이지 열기**로 ChatGPT 없이 시연할 수 있어요.

## 보낼 때 하는 일

| 보내는 것 | 검사하는 것 | 가리는 방법 |
| --- | --- | --- |
| **글** | 주민번호·운전면허·여권, 카드, 전화, 이메일, 계좌, 주소, 이름, 건강 정보, **비밀키**(API 키, 토큰, 개인 키, 비밀번호 값) | `[이름1]`, `[비밀키1]` 같은 자리표시로 바꿈 |
| **사진** | 사진 속 글자(OCR, 단어 단위), 촬영 위치(GPS)·EXIF | 그 자리를 `[이름1]` 자리표시 상자로 덮고, 다시 저장해 GPS·EXIF 삭제 |
| **PDF** | 글자 층 + 사진이 든/스캔한 페이지는 OCR, 보이지 않는 글자, 작성자 정보 | 가릴 내용이 있는 페이지만 그림으로 다시 만들어 **밑에 있던 글자까지 삭제** (나머지 페이지는 그대로) |
| **Word · PPT · 한글(hwpx)** | 본문·표·머리글·메모·슬라이드 노트, 흰 글씨·아주 작은 글씨·숨김·슬라이드 밖 글자, 작성자 정보 | 원래 형식 그대로 글자만 자리표시로 바꿈 (서식 유지), 숨은 글자·작성자 정보 삭제 |
| **Excel** | 글자 칸 + `이름/성명` 열의 이름, 작성자 정보 | 원래 형식 그대로 해당 칸만 바꿈 |
| **텍스트 파일** (txt, md, csv, json, 코드 등) | 글과 같음 | 자리표시로 바꾼 새 파일 |
| **예전 한글(.hwp)** | 검사 못 함 | hwpx나 PDF로 저장하라고 안내 |
| **그 밖의 형식** | 검사 못 함 | 경고 후 보낼지 직접 선택 (기본은 안 보냄) |

## 위험도 3단계

| 단계 | 처음 상태 | 예 |
| --- | --- | --- |
| 항상 가림 | 켜진 채 잠김, 끄려면 "정말 가리지 않고 보낼까요?" 확인 한 번 더 | 주민번호·운전면허·여권, 카드, 계좌, 비밀키 |
| 가리기 권장 | 켜짐, 1클릭으로 끌 수 있음 | 전화, 이메일, 주소, 사진 GPS |
| 경고만 | 꺼짐, 1클릭으로 켜서 가릴 수 있음 | 이름 후보, 숨은 글자, 건강 정보 |

AI 답변 속 `[이름1]`은 **내 화면에서만** 원래 값으로 보여주고(파란 밑줄), 오른쪽 아래 `원문 보기 ⇄ 가림 보기`로 바꿔 볼 수 있습니다.
입력창을 찾지 못하면 페이지 위에 **"보호 꺼짐"** 경고 띠가 뜹니다.

## 폴더 구조

```
ai-checkpoint/
├─ wxt.config.js          확장 이름·권한·보안 정책 (manifest.json은 WXT가 자동 생성)
├─ entrypoints/           크롬이 직접 실행하는 곳
│  ├─ content.js          ChatGPT·Claude 페이지에서 실행 → src/content.js 시작
│  ├─ background.js       OCR·문서 요청을 오프스크린 문서로 전달
│  ├─ offscreen/          보이지 않는 작업 페이지 (OCR + 문서 엔진)
│  ├─ popup/              확장 아이콘 창 (Figma ③)
│  └─ demo/               시연용 데모 페이지
├─ src/                   실제 기능
│  ├─ detector.js         탐지기 입구 (AIGateDetector) — 실제 코드는 아래 detector/ 폴더
│  ├─ detector/           탐지기를 기능별로 나눈 파일
│  │  ├─ types.js         유형 표 · 위험도 계산 (S × C → 단계)
│  │  ├─ normalize.js     1단계 정규화 (전각·대시·보이지 않는 글자)
│  │  ├─ rules-secret.js  2단계 후보 추출 — 비밀키·비밀번호 규칙
│  │  ├─ rules-personal.js 2단계 후보 추출 — 개인정보 규칙
│  │  ├─ validate.js      3단계 검증 (체크섬 · Luhn · 생년월일)
│  │  ├─ context.js       4단계 문맥 가중
│  │  ├─ detect.js        탐지 본체 detect() · 겹침 정리
│  │  ├─ hidden.js        숨은 글자 · 명령형 문구
│  │  ├─ mask.js          가리기 (자리표시로 바꾸기)
│  │  ├─ tokens.js        사진·PDF 글자 조각에서 찾기 (가릴 상자 좌표)
│  │  └─ restore.js       답변 속 자리표시 되돌리기
│  ├─ content.js          콘텐츠 스크립트 입구 (startContentScript) — 실제 코드는 아래 content/ 폴더
│  ├─ content/            콘텐츠 스크립트를 기능별로 나눈 파일
│  │  ├─ state.js         공용 상태(ctx) · 설정 불러오기 · 통계 기록 · 이벤트 막기
│  │  ├─ editor.js        입력창 찾기 · 읽기 · 쓰기 · 다시 보내기
│  │  ├─ send-guard.js    1) 글 보내기 가로채기
│  │  ├─ file-guard.js    2) 파일 가로채기 (붙여넣기 · 끌어다 놓기 · 첨부 버튼)
│  │  ├─ restore-view.js  3) 답변 속 자리표시를 내 화면에서만 원래 값으로
│  │  └─ protection.js    4) 보호 꺼짐 경고
│  ├─ adapters/           사이트별 입력창·보내기 버튼 선택자 (chatgpt.js · claude.js)
│  ├─ ui.js               경고 창 전부 (Figma ①②④) — Shadow DOM
│  ├─ files.js            보낼 파일 분류 → 검사 → 결과 화면 → 가린 파일
│  ├─ image.js      사진 GPS·EXIF, 회전·흑백·대비 보정, 가린 사진 만들기
│  ├─ draw.js             검은 박스 + 흰 글씨 [이름1] 그리기 (사진·PDF 공용)
│  ├─ ocr.js              사진 글자 읽기 (Tesseract.js)
│  └─ doc-engine.js       문서 엔진 (PDF·Word·PPT·Excel·hwpx)
├─ public/lib/            tesseract(한국어·영어), pdfjs, pdf-lib, jszip — 그대로 복사돼 확장 안에 포함
├─ docs/                  문서 (eval-result.md: 합성 문장 평가 결과)
├─ samples/               가짜 샘플 (make_samples.py로 생성, 저장소에 안 올림)
└─ tests/
   ├─ detector.test.js    탐지기 단위 시험 (Vitest)
   ├─ eval/run-eval.js    합성 문장 평가 (npm run eval)
   ├─ e2e_sites.py        ChatGPT·Claude 흉내 페이지로 가로채기 시험
   ├─ e2e_restore.py      AI 답변 복원 시험
   ├─ e2e_demo.py         데모 페이지 시험 (인터넷 주소 찾기를 막고 실행)
   ├─ make_samples.py     가짜 샘플 문서 만들기
   └─ fixtures/           시험용 파일 (make_samples.py로 생성)
```

UI 부분만 보고 싶으면 `src/ui.js`(경고 창), `entrypoints/popup/`(팝업), `src/content.js`의 답변 복원 부분을 보면 됩니다.

## v0.4(WXT 이전)에서 달라진 점

- 파일끼리 `globalThis.AIGateUI` 같은 공용 이름 대신 `import` / `export`로 연결
- `manifest.json` → `wxt.config.js` + `entrypoints/` 에서 자동 생성
- `lib/` → `public/lib/`, `offscreen/offscreen.js` → `src/ocr.js`, `offscreen/doc-engine.js` → `src/doc-engine.js`
- `popup/`, `demo/` → `entrypoints/popup/`, `entrypoints/demo/` (빌드하면 `popup.html`, `demo.html`)
- pdf.js는 PDF를 처음 열 때 불러옴 (오프스크린 문서가 첫 요청을 놓치지 않도록)
- 단위 시험: `node tests/detector.test.js` → `npm test` (Vitest)
- UI 미리보기(`ui-preview/`)는 이 버전에 넣지 않았어요. 필요하면 `src/ui.js`와 가짜 샘플 결과로 따로 만들어요.

## 써보기 (가짜 샘플만 쓰세요)

`samples/` 폴더의 파일은 모두 **가짜 정보**입니다. 시험할 때 실제 개인 문서는 쓰지 마세요.
확장이 제대로 동작하지 않으면 원본이 그대로 올라갈 수 있기 때문입니다.

샘플 파일은 저장소에 들어 있지 않아요. 처음 한 번 `python3 tests/make_samples.py`를 실행하면 `samples/`와 `tests/fixtures/`에 아래 파일이 생겨요.

| 파일 | 들어 있는 것 |
| --- | --- |
| `샘플_임대차계약서.jpg` | 사진 속 이름·주민번호·연락처·계좌·주소 + GPS |
| `샘플_창밖풍경_위치정보.jpg` | 글자 없는 사진 + GPS |
| `샘플_이력서.docx` | 개인정보 + GitHub 토큰 + **흰 글씨 숨은 명령** + 작성자 정보 |
| `샘플_발표자료.pptx` | 연락처 + 슬라이드 노트 + **1pt 글씨·슬라이드 밖 숨은 명령** |
| `샘플_고객명단.xlsx` | 이름 열, 전화, 이메일, 주소, 카드 |
| `샘플_계약요약.pdf` | 글자 층 개인정보 + **흰 글씨 숨은 명령** + 계약서 사진 페이지(OCR) + 작성자 |
| `샘플_서버설정.txt` | 비밀번호 값, OpenAI 키, URL 속 비밀번호 |
| `tests/fixtures/시험_신청서.hwpx` | 한글 엔진 시험용 최소 파일 (한글 프로그램용 정식 샘플 아님) |

## 브라우저 시험 (선택)

```bash
npm run build
pip install playwright && playwright install chromium
python3 tests/e2e_sites.py
python3 tests/e2e_restore.py   # AI 답변 복원 (이스케이프·전각 괄호·나뉜 노드·스트리밍)
python3 tests/e2e_demo.py all samples/*.jpg samples/*.docx samples/*.pptx samples/*.xlsx samples/*.pdf samples/*.txt
```

이번 버전 시험 결과 (헤드리스 크롬, 가짜 샘플, 빌드한 `.output/chrome-mv3`):

| 시험 | 결과 |
| --- | --- |
| 탐지기 단위 시험 | 83개 통과 (속도 시험 3개 별도) |
| 합성 문장 평가 (`npm run eval`) | 1,233문장 · 정형 개인정보 재현율·정밀도 100% (`docs/eval-result.md`) |
| 글 가로채기 (ChatGPT 흉내 Enter, Claude 흉내 버튼) | `[전화1]`, `[비밀키1]`로 바뀌어 전송, 답변은 화면에서 복원·전환 |
| 지원하지 않는 사이트 | 검사하지 않고 그대로 전송 |
| 첨부 버튼 가로채기 | 가린 Word·사진 파일로 바꿔 전달, 취소하면 아무것도 안 올라감 |
| 보호 꺼짐 | 입력창 없는 Claude 흉내 페이지에서 경고 띠 표시 |
| 사진 · Word · PPT · Excel · PDF · txt · hwpx | 모두 검사 후 가린 파일 생성 (인터넷 주소 찾기를 막은 상태에서도 동작) |

## 알아둘 점

- **사이트 화면 구조가 바뀌면** 입력창·보내기 버튼을 못 찾을 수 있습니다. 실제 사이트에서 먼저 확인하고 `src/content.js`의 `SITES`를 고치세요. (시험은 주소만 같은 가짜 페이지로 했습니다.)
- **이름 탐지는 규칙 기반 추정**입니다 ('경고만' 단계). "이름: 홍길동", "김민수 씨", 표의 `이름` 열처럼 단서가 있을 때만 찾습니다. 다음 단계에서 한국어 개체명 인식 모델로 교체할 계획입니다 (`TODO(모델)`).
- **OCR은 놓칠 수 있습니다.** 결과 화면의 "AI에 보낼 사진" 미리보기를 꼭 확인하세요.
- **PDF**에서 가린 페이지는 그림이 되어 AI가 그 페이지를 OCR로 읽습니다. 암호 걸린 PDF는 검사하지 못합니다. 앞 40쪽까지만 검사합니다.
- **Excel**은 글자로 저장된 칸만 검사합니다. 숫자로 저장된 칸은 놓칠 수 있습니다.
- PPT의 **흰 글씨**는 어두운 배경 위 정상 글씨일 수 있어 '경고'(체크 안 됨)로만 표시합니다.
- 자리표시 대응표는 **탭 메모리에만** 둡니다. 새로고침하면 이전 답변은 복원되지 않습니다.
- 사이트에 따라 가린 파일로 바꿔치기가 안 될 수 있습니다. 그때는 데모 페이지에서 가린 파일을 받아 직접 올리세요.

## 지킬 것

- **가짜 정보로만 시험**하세요. 실제 개인정보·실제 신분증 사진은 쓰지 않아요. 실제 파일이 섞일 수 있는 건 `private-samples/`에만 두세요 (`.gitignore`로 막혀 있어요).
- 라이브러리와 언어 데이터는 `public/lib/`에 넣어 확장 안에 같이 묶어요. 인터넷(CDN)에서 받아오지 않아요.
- `node_modules/`, `.output/`, `.wxt/`는 GitHub에 올리지 않아요 (`.gitignore`). 받은 사람은 `npm install`만 하면 돼요.

## 팀

| 이름 | 담당 |
|---|---|
| 이석희 | |
| 신민혁 | |
| 김지민 | |

## 협업 규칙

- main에서 직접 작업하지 않고, 브랜치 → PR → 다른 팀원 승인 후 머지
- 실제 개인정보·키·토큰은 올리지 않고, 테스트는 합성(가짜) 데이터만 사용

## 라이브러리 (모두 `public/lib/` 안에 포함, 실행 중 인터넷에서 받지 않음)

Tesseract.js (Apache-2.0) · pdf.js 6.5 (Apache-2.0) · pdf-lib 1.17 (MIT) · JSZip 3.10 (MIT/GPLv3 중 MIT 선택). 각 폴더의 LICENSE 참고.
