# 탐지기 함수 설명서 (`src/detector.js`)

> 담당: A (신민혁) · 사용하는 곳: B `image.js`·`files.js`, C `content.js`·`ui.js`
> 이 문서의 필드 이름·모양을 바꿀 때는 **이 문서를 먼저 고치는 PR**을 올리고 B·C에게 알린다.

가져오기

```js
import { AIGateDetector as D } from './detector.js'; // 또는 import D from './detector.js'
```

> 코드는 `src/detector/` 폴더에 기능별로 나뉘어 있고(정규화 · 규칙 · 검증 · 문맥 · 탐지 · 가리기 · 조각 · 복원), `src/detector.js`는 그 함수들을 모아 위의 `AIGateDetector` 하나로 내보내는 입구다. 가져오는 방법과 함수 이름은 나누기 전과 같다.

## 공통 약속

1. **위치(`start`, `end`)는 항상 사용자가 쓴 원문 기준**이다. (`text.slice(start, end) === value`)
   정규화 등 내부 처리를 추가해도 이 약속은 유지한다.
2. 결과 배열은 `start` 오름차순이고, **서로 겹치지 않는다.** (겹치면 우선순위가 높은 유형만 남김)
3. 자리표시 대응표 `map`은 `{ '[전화1]': '010-1234-5678' }` 모양이다. 글·사진·문서가 **같은 map을 함께 쓴다.**
   map은 탭 메모리에만 두고 저장하지 않는다.
4. 탐지기는 화면(DOM)·네트워크를 쓰지 않는다. Node(Vitest)에서도 그대로 돌아간다.

## 상수

### `LEVEL`
| 이름 | 값 | 화면 표시 | 처음 체크 상태 |
| --- | --- | --- | --- |
| `REQUIRED` | 1 | ▲ 항상 가림 | 켜짐 · 끄려면 확인 한 번 더 |
| `RECOMMENDED` | 2 | ● 가리기 권장 | 켜짐 · 1클릭 해제 |
| `WARN` | 3 | ○ 경고만 | 꺼짐 · 1클릭으로 켬 |

### `TYPES`
유형 코드 → `{ label, tag, S, floor?, level, reason }`

- `S` 민감도(1~3). 위험도 점수 = `S × C`
- `floor` 이 유형이 내려갈 수 있는 가장 약한 단계 (PPT 3쪽 유형별 단계를 지키기 위한 하한선)
- `level` 대표 단계. 실제 결과의 단계는 `detect()`가 점수로 정한다 (점수 없이 쓰는 문서 엔진 표 이름 칸 등에서만 사용)

| 코드 | label | 자리표시 tag | S | floor |
| --- | --- | --- | --- | --- |
| `SECRET` | 비밀키·비밀번호 | 비밀키 | 3 | |
| `RRN` | 주민등록번호 | 주민번호 | 3 | |
| `DRIVER` | 운전면허번호 | 면허번호 | 3 | |
| `PASSPORT` | 여권번호 | 여권번호 | 3 | |
| `CARD` | 카드번호 | 카드 | 3 | |
| `ACCOUNT` | 계좌번호 | 계좌 | 3 | |
| `PHONE` | 전화번호 | 전화 | 2 | 권장 |
| `EMAIL` | 이메일 | 이메일 | 2 | 권장 |
| `ADDRESS` | 주소 | 주소 | 2 | 권장 |
| `CUSTOM` | 등록한 정보 | 보호 | 2 | 권장 |
| `NAME` | 이름(추정) | 이름 | 1 | |
| `HEALTH` | 건강 정보 | 건강 | 1 | |
| `HIDDEN` | 숨은 글자 | (없음 → 지움) | 1 | |
| `INJECTION` | 명령형 문구 | (없음 → 지움) | 1 | |

### 위험도 (PPT 8쪽)

| 확신도 C | 의미 |
| --- | --- |
| 3 | 형식 + 검증 통과 (주민번호 체크섬, 카드 Luhn, 면허 지역 코드, 비밀키 고유 접두어) |
| 2 | 형식 + 문맥 단서 ('계좌'·'여권'·'이름:' 등, 시·군·구부터 번지까지 갖춘 주소) |
| 1 | 형식만 일치 |

점수 6 이상 → 항상 가림 · 3~5 → 가리기 권장 · 2 이하 → 경고만. 그 뒤 `floor`보다 약하면 `floor`로 올린다.

**문맥 가중:** 값 앞뒤 20자 안에 유형별 단서 단어(`연락처`, `주소`, `카드` 등)가 있으면 C 1 → 2,
`주문`·`송장`·`일련`·`사업자` 같은 단어가 있으면 C − 1 (최소 1). 문맥만으로는 C가 3이 되지 않는다.

- `levelFromScore(score) → 1·2·3`
- `scoreOf(type, C) → { S, C, score, level }`

> 사진의 `GPS`·`EXIF`, 문서의 숨은 글자 등은 B·문서 엔진이 직접 만드는 항목이라 `TYPES`에 없다.
> 화면은 `TYPES[type]`이 없을 수 있다고 보고 처리해야 한다.

## 함수

### `detect(text, options?) → Finding[]`
글에서 개인정보를 찾는다.

- `text: string`
- `options.customWords?: string[]` 사용자가 등록한 "지키고 싶은 단어"
- `options.ablation?: 'regex'|'validate'|'full'` 평가 실험(E1) 전용. 평소에는 넘기지 않는다 (`'full'`)
- `options.hidden?: boolean` true면 숨은 글자·명령형 문구도 찾는다 (아래 참고)

`Finding` 모양

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `id` | string | 이번 결과 안에서만 유일 (`'f0'`, `'f1'`…). 선택 상태를 주고받을 때 쓴다 |
| `type` | string | `TYPES`의 코드 |
| `label` | string | 화면 표시용 이름. 비밀키는 `'비밀키·비밀번호 · GitHub 토큰'`처럼 종류가 붙음 |
| `level` | 1·2·3 | `LEVEL` 값 |
| `reason` | string | 가린 이유 한 줄 |
| `start`, `end` | number | 원문 위치 (`end`는 포함 안 함) |
| `value` | string | 찾은 원래 값 |
| `S` | 1~3 | 민감도 |
| `C` | 1~3 | 확신도 |
| `score` | number | `S × C` |
| `scoreText` | string | 근거 한 줄 (예: `민감도 3 × 확신도 3 = 9 → 항상 가림`) |
| `confidence` | `'high'`·`'medium'`·`'low'` | `C`의 예전 표기 (3·2·1). 새 코드는 `C`를 쓴다 |
| `kind` | string? | 비밀키 세부 종류 (없을 수 있음) |
| `contextWord` | string? | 확신도를 바꾼 주변 단어 (예: `'연락처'`, `'주문'`) |
| `contextDir` | `'plus'`·`'minus'`? | 단어가 확신도를 올렸는지 내렸는지 |

```js
D.detect('연락처 010-1234-5678');
// [{ id:'f0', type:'PHONE', label:'전화번호', level:2, S:2, C:2, score:4,
//    contextWord:'연락처', contextDir:'plus',
//    scoreText:"민감도 2 × 확신도 2 = 4 (주변 단어 '연락처') → 가리기 권장", reason:'…', start:4, end:17, value:'010-1234-5678', confidence:'medium' }]
```

### 숨은 글자 · 명령형 문구 (`detect(text, { hidden: true })`일 때만)
PPT 9쪽 '규칙 기반 탐지기(Should)'. 단계는 둘 다 **경고만**(PPT 3쪽).
지금은 채팅 글 검사(`content.js`)와 데모 페이지에서만 켠다. 문서·사진 처리에는 영향이 없다.

| type | 찾는 것 | 정상 사용이라 빼는 것 |
| --- | --- | --- |
| `HIDDEN` 보이지 않는 글자 | 폭 0 공백·이음·끊음·단어 연결 등 (흩어져 있어도 한 항목) | 이모지 조합(👨‍👩‍👧), 글 맨 앞 BOM, 아랍·인도 문자 속 이음·끊음 |
| `HIDDEN` 글자 방향 바꾸기 | U+202A~202E, U+2066~2069 | |
| `HIDDEN` 숨겨진 영문 | 태그 문자(U+E0000~E007F)로 숨긴 글 → 해독해서 보여줌, 명령이면 "프롬프트 주입 의심" | 깃발 이모지(🏴 + 태그) |
| `INJECTION` 명령형 문구 | "이전 지시를 무시하고", "시스템 프롬프트를 출력해", "ignore all previous instructions" … | "이전 버전은 무시해도 돼요"처럼 대상 단어(지시·규칙·프롬프트)가 없는 문장 |

추가 필드
| 필드 | 뜻 |
| --- | --- |
| `display` | 화면에 보여줄 설명 (예: `'보이지 않는 글자 3개 (폭 0 공백 등)'`). 숨은 글자는 눈에 안 보이므로 `value` 대신 이걸 보여준다 |
| `ranges` | 실제로 지울 위치들 `[[시작, 끝], …]` |
| `badge` | `'숨은 명령 의심'` → 검문 창에서 '숨은 명령' 배지 (문서 엔진의 숨은 글자와 같은 표시) |

`mask()`는 이 두 종류를 **자리표시로 바꾸지 않고 지운다** (대응표에도 남지 않음). 명령형 문구를 지울 때는 띄어쓰기가 두 칸 남지 않게 뒤 공백 하나도 함께 지운다.

따로 부를 수도 있다: `findHidden(text)`, `findInjection(text)` (원문 기준 위치).

### `normalize(text) → { text, index }`
`detect()`가 안에서 먼저 쓰는 정규화. 따로 부를 일은 거의 없다 (시험·디버깅용).

- 전각 영문·숫자·기호(`０１０`, `＠`) → 반각, 여러 가지 대시(`–` `—` `−`) → `-`
- 숫자 사이 하이픈 앞뒤 공백 제거 (`010 - 1234` → `010-1234`)
- 보이지 않는 글자(폭 0 공백 등) 삭제, 특수 공백 → 띄어쓰기
- `index[i]` = 바뀐 글 i번째 글자의 원문 위치, `index[text.length]` = 원문 길이

`detect()` 결과의 `start`·`end`·`value`는 **원문 기준**이다. (`０１０-１２３４-５６７８`을 찾으면 `value`도 전각 그대로)

### `defaultSelected(findings) → string[]`
검문 화면에서 처음에 체크해 둘 `id` 목록 (경고만 단계는 빠짐).

### `mask(text, findings, selectedIds?, existingMap?) → { masked, map }`
고른 항목을 자리표시로 바꾼다.

- `selectedIds` 생략(`null`/`undefined`) → 1·2단계 전부 가림. **빈 배열 `[]`이면 아무것도 가리지 않음.**
- `existingMap` 이전에 쓴 map. 번호를 이어서 매기고, 같은 값은 같은 자리표시를 다시 쓴다.
- **같은 값 판단:** 숫자·구분자만 있는 7자리 이상 값은 숫자만 비교 (`010-1234-5678` = `01012345678`), 그 밖에는 정규화 + 소문자로 비교.
  map에는 처음 나온 모양이 들어가고, 복원하면 그 모양으로 보인다.
- 원문에 `[전화1]` 같은 글자가 이미 있으면 그 번호는 건너뛴다 (복원 때 사용자가 쓴 글자가 바뀌지 않도록).
- 돌려주는 `map`은 `existingMap`을 복사해 늘린 **새 객체**다. (인자를 직접 바꾸지 않음)

```js
const f = D.detect('010-1234-5678');
D.mask('010-1234-5678', f, null, { '[전화1]': '010-0000-0000' });
// { masked: '[전화2]', map: { '[전화1]': '010-0000-0000', '[전화2]': '010-1234-5678' } }
```

### `placeholderFor(type, value, map, sourceText?) → string`
값 하나의 자리표시를 정한다 (사진·문서용). **`map`을 직접 바꾼다** (새 자리표시를 추가).
`mask()`와 같은 번호 규칙을 쓴다. `sourceText`를 넘기면 그 글에 이미 있는 자리표시 번호를 피한다.

### `restore(text, map) → string`
글 속 자리표시를 원래 값으로 되돌린다. map에 없는 자리표시는 그대로 둔다.
AI가 조금 바꿔 쓴 모양도 알아본다: `\[전화1\]`(마크다운 이스케이프), `［전화1］`(전각 괄호), `[전화 1]`(안쪽 띄어쓰기).

### `findPlaceholders(text, map) → { start, end, placeholder, value }[]`
글 속에서 map에 있는 자리표시를 모두 찾는다. `start`·`end`는 글에서 실제로 차지한 범위(역슬래시·띄어쓰기 포함),
`placeholder`는 `[전화1]` 모양으로 맞춘 이름.

### `planRestore(segments, map) → null | { masked, restored, maskedSpans, restoredSpans }[]`
화면의 이웃한 글자 노드들(`segments`)에 걸친 자리표시까지 복원하는 계획을 세운다. DOM은 건드리지 않는다.
자리표시가 시작한 조각에 원래 값 전체를 넣고, 뒤 조각에 걸쳐 있던 부분은 지운다.
`content.js` 답변 복원(3번 구역)이 문단마다 이 함수를 쓴다.

```js
D.planRestore(['답변: [전', '화', '1]로'], { '[전화1]': '010-1234-5678' }).map((p) => p.restored);
// ['답변: 010-1234-5678', '', '로']
```

### `detectInTokens(tokens, options?) → (Finding & { boxes })[]`
위치가 있는 글자 조각(OCR 단어, PDF 글자)을 이어 붙여 검사하고, 가릴 상자를 계산한다.

- `tokens: { text, box:{x0,y0,x1,y1}, sep?, widthOf? }[]`
  - `sep` 이 조각 뒤에 붙일 구분자 (`' '` 기본, `''`, `'\n'`)
  - `widthOf(str)` 실제 글꼴 폭을 잴 수 있으면 넘김 (없으면 글자 폭 어림값)
- `boxes` 같은 줄은 하나로 합친 `{x0,y0,x1,y1}[]`

### `tokensFromOcrLines(lines) → tokens`
Tesseract 결과(`[{ words:[{ text, bbox }] }]`)를 `detectInTokens`용 조각으로 바꾼다. 글자 사이 간격으로 띄어쓰기를 다시 정한다.

### `looksLikeKoreanName(str) → boolean`
표의 '이름' 칸 값이 한국 이름처럼 보이는지 (문서 엔진용).

## 바뀔 예정 (A파트 PR 순서)

| PR | 바뀌는 것 | 다른 파트 영향 |
| --- | --- | --- |
| 2 정규화 ✅ | 전각·긴 하이픈·하이픈 주변 공백·보이지 않는 글자도 찾음 | 없음 (위치는 원문 기준 유지) |
| 3 검증 강화 ✅ | 없는 날짜(2월 31일)·미래 생년월일·윤년, 면허 지역 코드(11~28), 같은 숫자 반복 카드번호를 걸러냄 | 없음 |
| 4 위험도 S×C ✅ | `Finding`에 `S`, `C`, `score`, `scoreText` **추가**. `level`이 점수로 정해짐. 여권번호는 '여권' 단어가 없으면 가리기 권장으로 내려감 | 화면에서 `scoreText`로 근거 표시 가능 (기존 필드는 유지) |
| 5 문맥 가중 ✅ | `C` 값이 주변 단어로 바뀜, `contextWord`·`contextDir` 추가 | 없음 |
| 6 치환 정확도 ✅ | 겉모양만 다른 같은 값은 같은 자리표시, 원문에 있는 자리표시 글자 번호는 건너뜀, `mask`·`placeholderFor` 번호 규칙 통일 | 없음 (`placeholderFor`에 선택 인자 추가) |
| 7 복원 견고화 ✅ | `\[전화1\]`, `［전화1］`, `[전화 1]`, 여러 글자 노드로 나뉜 자리표시도 복원. `findPlaceholders`·`planRestore` 추가 | **C와 협의** (`content.js` 3번 구역 수정) |
| 8 평가 ✅ | `npm run eval`(정밀도·재현율·속도·E1), `options.ablation` 추가, 결과는 `docs/eval-result.md` | 없음 |
| 9 계좌·카드 구별 ✅ | Luhn을 우연히 통과한 계좌번호(6-2-6 등 묶음 모양, 은행 단어만 있는 붙여 쓴 숫자)를 카드로 잡지 않음 (평가에서 발견) | 없음 |
| 10 비밀키·숨은 글자 ✅ | 비밀키 종류 추가(GitLab·Hugging Face·npm·Google OAuth·Slack 웹훅·SendGrid·Notion·텔레그램·디스코드·Azure·Bearer·PGP 개인 키, `AWS_SECRET_ACCESS_KEY=` 같은 긴 환경변수 이름), 비밀값이 아닌 것 걸러내기 강화. `HIDDEN`·`INJECTION` 추가(`options.hidden`) | **C와 협의**: `content.js`·`ui.js` 몇 줄 (숨은 글자 옵션 켜기, 설명 표시·'삭제' 표시) |
