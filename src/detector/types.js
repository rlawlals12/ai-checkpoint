/**
 * 탐지 유형과 위험도 계산
 * - 위험 등급(LEVEL), 유형 표(TYPES: 이름·자리표시 태그·민감도 S·하한 floor·이유)
 * - 위험도 = 민감도 S × 확신도 C → 단계 (levelFromScore, scoreOf), 점수 근거 문장(scoreTextOf)
 * 다른 파일을 부르지 않는다.
 */

/** 위험 등급: 1 = 반드시 가림, 2 = 가리기 권장, 3 = 경고만 */
const LEVEL = { REQUIRED: 1, RECOMMENDED: 2, WARN: 3 };

/**
 * 탐지 유형 정의 (우선순위 순서 = 겹칠 때 먼저 이기는 순서)
 * - label:  화면에 보여줄 이름
 * - tag:    자리표시 이름 ([전화1]의 '전화')
 * - S:      민감도 1~3 (PPT 8쪽). 위험도 점수 = S × 확신도 C
 * - floor:  이 유형이 내려갈 수 있는 가장 약한 단계 (PPT 3쪽의 유형별 단계를 지키기 위한 하한선, 없으면 하한 없음)
 * - level:  이 유형의 대표 단계. 실제 단계는 detect()가 점수로 정한다 (문서 엔진의 표 이름 칸처럼 점수 없이 쓸 때만 사용)
 * - reason: 경고 창에 보여줄 "가린 이유" 한 줄
 *
 * ⚠️ floor를 둔 이유: PPT 8쪽 표대로면 전화·이메일·주소는 '형식만 일치'일 때 C=1 → 2×1=2 → 경고만이 되는데,
 *    PPT 3쪽은 이들을 '가리기 권장'으로 정했다. 두 슬라이드를 함께 지키려고 하한선을 둔다. (팀 결정 사항, 바꾸려면 여기만 고친다)
 */
const TYPES = {
  SECRET: { label: '비밀키·비밀번호', tag: '비밀키', S: 3, level: LEVEL.REQUIRED, reason: '노출되면 다른 사람이 내 계정이나 유료 서비스를 쓸 수 있어요' },
  RRN: { label: '주민등록번호', tag: '주민번호', S: 3, level: LEVEL.REQUIRED, reason: '평생 바꾸기 어려운 고유식별정보예요' },
  DRIVER: { label: '운전면허번호', tag: '면허번호', S: 3, level: LEVEL.REQUIRED, reason: '법으로 특히 보호하는 고유식별정보예요' },
  PASSPORT: { label: '여권번호', tag: '여권번호', S: 3, level: LEVEL.REQUIRED, reason: '법으로 특히 보호하는 고유식별정보예요' },
  CARD: { label: '카드번호', tag: '카드', S: 3, level: LEVEL.REQUIRED, reason: '결제 정보라 노출되면 부정 사용될 수 있어요' },
  PHONE: { label: '전화번호', tag: '전화', S: 2, floor: LEVEL.RECOMMENDED, level: LEVEL.RECOMMENDED, reason: '본인을 특정하거나 직접 연락할 수 있는 정보예요' },
  EMAIL: { label: '이메일', tag: '이메일', S: 2, floor: LEVEL.RECOMMENDED, level: LEVEL.RECOMMENDED, reason: '계정 아이디나 연락처로 쓰여 본인을 특정할 수 있어요' },
  ACCOUNT: { label: '계좌번호', tag: '계좌', S: 3, level: LEVEL.REQUIRED, reason: '은행 관련 단어 옆의 숫자라 계좌번호로 보여요. 금융 정보라 항상 가려요' },
  ADDRESS: { label: '주소', tag: '주소', S: 2, floor: LEVEL.RECOMMENDED, level: LEVEL.RECOMMENDED, reason: '사는 곳이나 일하는 곳을 알 수 있어요' },
  CUSTOM: { label: '등록한 정보', tag: '보호', S: 2, floor: LEVEL.RECOMMENDED, level: LEVEL.RECOMMENDED, reason: '내가 지키도록 등록한 단어예요' },
  NAME: { label: '이름(추정)', tag: '이름', S: 1, level: LEVEL.WARN, reason: '사람 이름일 수 있어요 · 가리려면 직접 켜세요' },
  HEALTH: { label: '건강 정보', tag: '건강', S: 1, level: LEVEL.WARN, reason: '민감정보라 꼭 필요한지 한 번 더 확인해 보세요' },
  // 숨은 글자·명령형 문구 (PPT 9쪽, PPT 3쪽 '경고만'). tag가 없다 = 자리표시로 바꾸지 않고 지운다 (mask의 REMOVE_TYPES)
  HIDDEN: { label: '숨은 글자', S: 1, level: LEVEL.WARN, reason: '화면에는 안 보이지만 AI에는 그대로 전달되는 글자예요. 켜면 지우고 보내요' },
  INJECTION: { label: '명령형 문구', S: 1, level: LEVEL.WARN, reason: "AI에게 '이전 지시를 무시하라'는 식의 명령형 문구예요(프롬프트 주입 의심). 복사해 온 글이라면 확인해 보세요. 켜면 이 문구를 빼고 보내요" },
};

/**
 * 위험도 점수 → 단계 (PPT 8쪽)
 * 6 이상 = 항상 가림, 3~5 = 가리기 권장, 2 이하 = 경고만
 */
function levelFromScore(score) {
  if (score >= 6) return LEVEL.REQUIRED;
  if (score >= 3) return LEVEL.RECOMMENDED;
  return LEVEL.WARN;
}

/** 확신도 숫자(C) → 예전 문자열 값. 기존 코드·화면과 맞추려고 confidence 필드도 계속 채운다 */
const C_NAME = { 3: 'high', 2: 'medium', 1: 'low' };

/**
 * 한 항목의 위험도를 계산한다.
 * 단계(level)는 숫자가 작을수록 강하므로, 하한선(floor)보다 약하면 floor로 끌어올린다.
 * @returns {{S:number, C:number, score:number, level:number}}
 */
function scoreOf(type, C) {
  const t = TYPES[type];
  const score = t.S * C;
  let level = levelFromScore(score);
  if (t.floor && level > t.floor) level = t.floor;
  return { S: t.S, C, score, level };
}

/**
 * 이름이 다른 개인정보와 함께 나오면 이유 문구만 바꾼다.
 * 2주차 결정(PPT 3쪽): 이름 후보는 '경고만' 단계 — 표시만 하고, 가리려면 사용자가 직접 켠다.
 * (W3 문맥 탐지가 들어가면 단계를 다시 정한다)
 */
const NAME_WITH_OTHERS = { level: LEVEL.WARN, reason: '다른 개인정보와 함께 있어 누구인지 알 수 있어요 · 가리려면 직접 켜세요' };

const PRIORITY = ['SECRET', 'RRN', 'DRIVER', 'PASSPORT', 'CARD', 'PHONE', 'EMAIL', 'ACCOUNT', 'ADDRESS', 'CUSTOM', 'NAME', 'HEALTH'];

const LEVEL_NAME = { 1: '항상 가림', 2: '가리기 권장', 3: '경고만' };

/** 점수 근거 문장. 하한선 때문에 단계가 올라갔으면 그 사실도 적는다 */
function scoreTextOf(type, { S, C, score, level }, c = {}) {
  // 문맥 단서가 확신도를 바꿨으면 어떤 단어 때문인지 함께 보여준다
  const why = c.contextWord ? ` (주변 단어 '${c.contextWord}'${c.contextDir === 'minus' ? '로 확신도 낮춤' : ''})` : '';
  const base = `민감도 ${S} × 확신도 ${C} = ${score}${why}`;
  return levelFromScore(score) === level ? `${base} → ${LEVEL_NAME[level]}` : `${base} → ${TYPES[type].label}는 최소 '${LEVEL_NAME[level]}'`;
}

export { LEVEL, TYPES, levelFromScore, C_NAME, scoreOf, NAME_WITH_OTHERS, PRIORITY, LEVEL_NAME, scoreTextOf };
