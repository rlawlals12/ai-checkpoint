/**
 * AI 검문소 - 개인정보 탐지기
 *
 * 글(문자열)에서 개인정보를 찾아 위치와 종류를 돌려주고,
 * 자리표시([이름1], [계좌1] 등)로 바꾸거나 다시 되돌리는 기능을 제공한다.
 *
 * - 형식이 정해진 정보(주민번호, 카드, 전화, 이메일, 계좌 등)는 규칙(정규식 + 검증)으로 찾는다.
 * - 비밀키(API 키, 토큰, 개인 키, 비밀번호 값)는 반드시 가림으로 처리한다.
 * - 이름은 지금은 "규칙 기반 추정"이다. 항상 경고만 하고, 다른 개인정보와 함께 있으면 이유 문구만 바뀐다. 실제 프로젝트에서는 한국어 개체명 인식(NER) 모델로 교체한다.
 *   (detectNamesWithModel 자리 참고)
 *
 * 브라우저(확장 프로그램)와 Node(테스트) 양쪽에서 쓸 수 있게 만들었다.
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

  // ---------------------------------------------------------------------------
  // 검증 함수
  // ---------------------------------------------------------------------------

  /**
   * 주민번호 뒷자리 첫 숫자 → 태어난 세기.
   * 1·2 = 1900년대 내국인, 3·4 = 2000년대 내국인, 5·6 = 1900년대 외국인, 7·8 = 2000년대 외국인
   * (9·0 = 1800년대는 사실상 쓰이지 않아 정규식에서 이미 뺐다)
   */
  const RRN_CENTURY = { 1: 1900, 2: 1900, 5: 1900, 6: 1900, 3: 2000, 4: 2000, 7: 2000, 8: 2000 };

  /** 윤년인지 (4로 나눠지되 100으로 나눠지면 아니고, 400으로 나눠지면 윤년) */
  const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

  /** 그 달의 마지막 날 (2월은 윤년이면 29일) */
  function daysInMonth(year, month) {
    return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  }

  /**
   * 주민번호 앞 6자리가 실제로 있을 수 있는 생년월일인지 확인한다.
   * - 월은 1~12, 일은 그 달의 마지막 날까지 (2월 30일, 4월 31일 같은 날짜는 탈락)
   * - 뒷자리 첫 숫자로 세기를 정해 윤년까지 확인 (000229는 2000년이면 통과, 1900년이면 탈락)
   * - 아직 오지 않은 날짜(미래에 태어남)는 탈락
   * @param {string} yy  @param {string} mm  @param {string} dd
   * @param {string} [genderDigit]  뒷자리 첫 숫자. 없으면 세기를 모르므로 윤년·미래 확인을 건너뛴다
   * @param {Date} [now]  시험에서 날짜를 고정하고 싶을 때만 넘긴다
   */
  function isValidBirth(yy, mm, dd, genderDigit, now = new Date()) {
    const m = Number(mm);
    const d = Number(dd);
    if (m < 1 || m > 12 || d < 1) return false;
    const century = RRN_CENTURY[genderDigit];
    if (!century) return d <= 31; // 세기를 모르면 예전처럼 31일까지만 본다
    const year = century + Number(yy);
    if (d > daysInMonth(year, m)) return false;
    // 미래 날짜는 있을 수 없다 (월은 0부터 세므로 m - 1)
    return new Date(year, m - 1, d) <= now;
  }

  /** 운전면허번호 앞 2자리(지역 코드)는 11~28 사이만 쓰인다 */
  const isValidDriverRegion = (code) => Number(code) >= 11 && Number(code) <= 28;

  /**
   * 주민번호 검증 숫자 확인.
   * 2020년 10월 이후 발급 번호는 이 공식을 따르지 않을 수 있으므로
   * "탈락 기준"이 아니라 "확신도"를 높이는 용도로만 쓴다.
   */
  function rrnChecksumOk(digits) {
    if (digits.length !== 13) return false;
    const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(digits[i]) * w[i];
    return (11 - (sum % 11)) % 10 === Number(digits[12]);
  }

  /** 카드번호 검증(Luhn 공식) */
  function luhnOk(digits) {
    let sum = 0;
    let dbl = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = Number(digits[i]);
      if (dbl) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      dbl = !dbl;
    }
    return digits.length >= 13 && sum % 10 === 0;
  }

  /** 같은 숫자만 반복되는지 (0000 0000 0000 0000은 Luhn은 통과하지만 카드번호가 아니다) */
  const isRepeatedDigit = (digits) => /^(\d)\1+$/.test(digits);

  const onlyDigits = (s) => s.replace(/\D/g, '');

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** 주변 글자(앞뒤 range 글자)에 키워드가 있는지 */
  function hasKeywordNear(text, start, end, regex, range = 20) {
    const around = text.slice(Math.max(0, start - range), Math.min(text.length, end + range));
    return regex.test(around);
  }

  // ---------------------------------------------------------------------------
  // 규칙 정의
  // ---------------------------------------------------------------------------

  const BANK_WORDS = /(계좌|은행|입금|송금|이체|국민|신한|우리|하나|농협|기업|카카오뱅크|케이뱅크|토스뱅크|새마을|우체국|수협|씨티|SC제일|부산은행|대구은행|경남은행|광주은행|전북은행|제주은행)/;
  const PASSPORT_WORDS = /(여권|passport)/i;
  const CARD_WORDS = /(카드|결제|신용|체크|card|visa|master)/i;
  /**
   * 카드번호를 나눠 쓰는 묶음 모양 (자리 수). 계좌번호(6-2-6, 3-3-6, 4-3-6 등)와 구별하는 데 쓴다.
   * 4-4-4-4: 대부분의 카드 · 4-6-5: 아멕스 · 4-6-4: 다이너스 · 4-4-4-4-3: 19자리 카드
   */
  const CARD_GROUPS = new Set(['4-4-4-4', '4-6-5', '4-6-4', '4-4-4-4-3', '4-4-4-1']);

  /**
   * 문맥 가중 (탐지 5단계 중 4단계, PPT 8쪽)
   * 찾은 값 앞뒤 CONTEXT_RANGE 글자 안에 단서 단어가 있으면 확신도를 조정한다.
   * - plus  단어가 있으면: 확신도 1 → 2 ("형식 + 문맥"). 3은 검증을 통과해야만 주므로 문맥만으로는 3이 되지 않는다
   * - minus 단어가 있으면: 확신도 −1 (최소 1). 주문번호·송장처럼 개인정보가 아닌 번호일 가능성이 높을 때
   * 둘 다 있으면 minus가 이긴다 (잘못 가리는 것보다, 놓친 걸 사용자가 켜는 쪽이 덜 위험한 유형은 floor가 지켜 준다)
   */
  const CONTEXT_RANGE = 20;
  const NOT_PERSONAL_NUMBER = /(주문|송장|운송장|일련|시리얼|serial|사업자|법인|모델|제품|품번|우편번호|ISBN|바코드|인보이스|invoice|order|tracking)/i;
  const CONTEXT = {
    RRN: { plus: /(주민|생년월일|주민등록)/, minus: NOT_PERSONAL_NUMBER },
    DRIVER: { plus: /(면허|운전)/, minus: NOT_PERSONAL_NUMBER },
    PASSPORT: { plus: PASSPORT_WORDS, minus: NOT_PERSONAL_NUMBER },
    CARD: { plus: CARD_WORDS, minus: NOT_PERSONAL_NUMBER },
    ACCOUNT: { minus: NOT_PERSONAL_NUMBER }, // 은행 단어는 규칙(accept)에서 이미 필수로 본다
    PHONE: { plus: /(전화|연락처|연락|휴대폰|핸드폰|휴대전화|폰번호|HP|H\.P|Tel|mobile|phone)/i },
    EMAIL: { plus: /(메일|e-?mail|이메일|연락)/i },
    ADDRESS: { plus: /(주소|거주|사는|살아|집|배송지|소재지|address)/i },
  };

  /**
   * 한 후보의 확신도에 문맥을 반영한다.
   * @returns {{C:number, contextWord?:string, contextDir?:'plus'|'minus'}}
   */
  function applyContext(type, C, text, start, end) {
    const rule = CONTEXT[type];
    if (!rule) return { C };
    const around = text.slice(Math.max(0, start - CONTEXT_RANGE), Math.min(text.length, end + CONTEXT_RANGE));
    // 찾은 값 자체는 빼고 앞뒤만 본다 (값 안의 글자가 단서로 잡히지 않도록)
    const outside = around.replace(text.slice(start, end), ' ');
    const minus = rule.minus && outside.match(rule.minus);
    if (minus) return { C: Math.max(1, C - 1), contextWord: minus[0], contextDir: 'minus' };
    const plus = rule.plus && outside.match(rule.plus);
    if (plus && C < 2) return { C: 2, contextWord: plus[0], contextDir: 'plus' };
    if (plus) return { C, contextWord: plus[0], contextDir: 'plus' };
    return { C };
  }

  // 흔한 성씨 (이름 추정용)
  const SURNAMES = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진나지엄변채원천방공현함염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부';
  const TITLES = '(?:씨|님|선생님|교수님|대리|과장|차장|부장|팀장|사원|주임|매니저|학생|군|양)';

  // 주소: (시·도) (시·군·구 1~2개) + (도로명 + 건물번호 | 동·읍·면·리 + 지번) + (동·호·층·건물명 등 상세주소)
  const SIDO = '(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청북|충청남|전라북|전라남|경상북|경상남)(?:특별자치시|특별자치도|특별시|광역시|도|시)?';
  const SIGUNGU = '[가-힣]{1,5}(?:시|군|구)';
  const ROAD = '(?:[가-힣0-9]{1,10}(?:읍|면|동)\\s+)?[가-힣A-Za-z0-9]{1,15}(?:\\s?(?:로|길))(?:\\s*\\d{1,4}번?(?:길|로))?\\s*\\d{1,5}(?:-\\d{1,5})?';
  const JIBUN = '[가-힣0-9]{1,10}(?:동|읍|면|리|가)\\s*(?:산\\s*)?\\d{1,5}(?:-\\d{1,5})?(?:번지)?';
  const BUILDING = '[가-힣A-Za-z0-9]{1,20}(?:아파트|빌라|빌딩|타워|오피스텔|맨션|하우스|상가|센터|프라자|플라자|대학교|학교|병원|캐슬|자이|푸르지오|래미안|힐스테이트|단지|마을)';
  const DETAIL = `(?:\\s*,?\\s*(?:\\d{1,4}\\s*동|[A-Z]\\s*동(?![가-힣])|\\d{1,5}\\s*호|(?:지하\\s*)?\\d{1,3}\\s*층|\\([^()\\n]{1,25}\\)|${BUILDING}))*`;
  const ADDRESS_REGEX = new RegExp(
    `(?<![가-힣])(?:${SIDO}\\s*(?:${SIGUNGU}\\s*){0,2}|(?:${SIGUNGU}\\s*){1,2})(?:${ROAD}|${JIBUN})(?![\\d-])${DETAIL}`,
    'g'
  );

  const HEALTH_WORDS = ['우울증', '공황장애', '조현병', '당뇨', '고혈압', '암 진단', '항암', '진단서', '처방전', '정신과', '임신', 'HIV', '성병', '수술', '난임'];

  /**
   * 규칙 목록. accept(m, text)는 후보가 맞으면 { C, kind? }를, 아니면 null을 돌려준다.
   * 확신도 C (PPT 8쪽)
   *   3 = 형식 + 검증 통과 (주민번호 체크섬, 카드 Luhn, 면허 지역 코드, 비밀키 고유 접두어 sk-·ghp_·AKIA…)
   *   2 = 형식 + 문맥 단서 (주변에 '계좌'·'여권'·'이름:' 같은 단어, 시·군·구부터 번지까지 갖춘 주소)
   *   1 = 형식만 일치 (전화·이메일 모양, '101동 1203호', '김민수 씨' 같은 이름 후보)
   */
  const RULES = [
    // ---- 비밀키·비밀번호 (반드시 가림) ----
    { type: 'SECRET', regex: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z]+ )*PRIVATE KEY-----/g, accept: () => ({ C: 3, kind: '개인 키(Private Key)' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])sk-(?:ant-|proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, accept: (m) => ({ C: 3, kind: m[0].startsWith('sk-ant-') ? 'Anthropic API 키' : 'OpenAI API 키' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9_])(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}/g, accept: () => ({ C: 3, kind: 'GitHub 토큰' }) },
    { type: 'SECRET', regex: /(?<![A-Z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Z0-9])/g, accept: () => ({ C: 3, kind: 'AWS 액세스 키' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 3, kind: 'Google API 키' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}/g, accept: () => ({ C: 3, kind: 'Slack 토큰' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9_])(?:sk|rk)_live_[A-Za-z0-9]{16,}/g, accept: () => ({ C: 3, kind: 'Stripe 키' }) },
    { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, accept: () => ({ C: 2, kind: '로그인 토큰(JWT)' }) },
    {
      // 주소 안의 비밀번호: https://user:비밀번호@host → 비밀번호 부분만
      type: 'SECRET',
      regex: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:([^\s@\/]+)@/gi,
      group: 1,
      accept: () => ({ C: 3, kind: '주소(URL) 속 비밀번호' }),
    },
    {
      // PASSWORD=..., api_key: "...", 비밀번호: ... → 값 부분만
      type: 'SECRET',
      regex: /(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|비밀번호|패스워드|비번)["']?\s*[:=]\s*["']?([^\s"'<>,;]{4,})/gi,
      group: 1,
      accept(m) {
        // 설명용 문장("비밀번호: 8자 이상")이나 빈칸 표시(****)는 제외
        if (/^\*+$|^x+$|^<.*>$|^\$\{/i.test(m[1]) || /자\s*이상|입력|변경/.test(m[1])) return null;
        return { C: 2, kind: '비밀번호·키 값' };
      },
    },
    {
      type: 'RRN',
      regex: /(?<!\d)(\d{2})(\d{2})(\d{2})[-\s]?([1-8])(\d{6})(?!\d)/g,
      accept(m) {
        // 생년월일이 실제 날짜가 아니면 주민번호가 아니다 (m[4] = 뒷자리 첫 숫자 → 세기)
        if (!isValidBirth(m[1], m[2], m[3], m[4])) return null;
        const digits = onlyDigits(m[0]);
        return { C: rrnChecksumOk(digits) ? 3 : 2 };
      },
    },
    {
      type: 'DRIVER',
      regex: /(?<!\d)(\d{2})-\d{2}-\d{6}-\d{2}(?!\d)/g,
      // 앞 2자리 지역 코드가 11~28이 아니면 면허번호가 아니다
      accept: (m) => (isValidDriverRegion(m[1]) ? { C: 3 } : null),
    },
    {
      type: 'PASSPORT',
      // 구형: M12345678 / 신형: M123A4567
      regex: /(?<![A-Za-z0-9])(?:[MSRODG]\d{8}|[MSRODG]\d{3}[A-Z]\d{4})(?![A-Za-z0-9])/g,
      accept(m, text) {
        const near = hasKeywordNear(text, m.index, m.index + m[0].length, PASSPORT_WORDS);
        return { C: near ? 2 : 1 };
      },
    },
    {
      type: 'CARD',
      regex: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
      accept(m, text) {
        const digits = onlyDigits(m[0]);
        if (digits.length < 13 || digits.length > 19) return null;
        if (isRepeatedDigit(digits)) return null; // 0000… 같은 채우기 숫자는 제외
        if (!luhnOk(digits)) return null;
        // [PR 9] 계좌번호도 10%쯤은 우연히 Luhn을 통과한다 (평가에서 발견).
        // 1) 카드번호 묶음 모양(4-4-4-4 등)이면 바로 카드로 본다
        const groups = m[0].split(/[ -]/).map((g) => g.length);
        const odd = groups.length > 1 && !CARD_GROUPS.has(groups.join('-'));
        if (!odd && groups.length > 1) return { C: 3 };
        // 2) 붙여 썼거나 낯선 묶음 모양인데 주변에 은행 단어만 있고 카드 단어는 없으면 계좌번호 규칙에 양보한다
        const near = (re) => hasKeywordNear(text, m.index, m.index + m[0].length, re);
        if (near(BANK_WORDS) && !near(CARD_WORDS)) return null;
        // 3) 낯선 묶음 모양은 버리지 않고 확신도만 낮춘다 (카드는 확신도와 상관없이 항상 가림)
        return { C: odd ? 2 : 3 };
      },
    },
    {
      type: 'PHONE',
      regex: /(?<!\d)(?:01[016789]|0(?:2|[3-6][1-5]|70))[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g,
      accept: () => ({ C: 1 }),
    },
    {
      type: 'EMAIL',
      regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
      accept: () => ({ C: 1 }),
    },
    {
      type: 'ACCOUNT',
      // 하이픈으로 나뉜 번호, 띄어 쓴 번호, 붙여 쓴 10~16자리 숫자 + 주변에 은행/계좌 단어가 있을 때만
      // (띄어 쓴 번호도 받아야 카드 규칙이 은행 단어 때문에 양보한 "국민은행 41111111 11111111"이 빠지지 않는다)
      regex: /(?<!\d)\d{2,6}(?:-\d{2,7}){1,4}(?!\d)|(?<!\d)\d{2,8}(?: \d{2,8}){1,3}(?!\d)|(?<!\d)\d{10,16}(?!\d)/g,
      accept(m, text) {
        const digits = onlyDigits(m[0]);
        if (digits.length < 10 || digits.length > 16) return null;
        if (!hasKeywordNear(text, m.index, m.index + m[0].length, BANK_WORDS)) return null;
        return { C: 2 };
      },
    },
    {
      type: 'ADDRESS',
      // 예: 서울특별시 관악구 관악로 1 / 서울 강남구 테헤란로 123길 45, 101동 1203호 / 성남시 분당구 정자동 178-1
      regex: ADDRESS_REGEX,
      accept: () => ({ C: 2 }),
    },
    {
      type: 'ADDRESS',
      // 예: 101동 1203호
      regex: /(?<![\d가-힣])\d{1,4}동\s*\d{1,4}호/g,
      accept: () => ({ C: 1 }),
    },
    {
      type: 'NAME',
      // "이름: 홍길동" / "성명 홍길동"
      regex: new RegExp(`(?:이름|성명|성함)\\s*[:：]?\\s*([${SURNAMES}][가-힣]{1,2})(?![가-힣])`, 'g'),
      group: 1,
      accept: () => ({ C: 2 }),
    },
    {
      type: 'NAME',
      // "김민수 씨", "박지은님", "이서연 대리"
      regex: new RegExp(`(?<![가-힣])([${SURNAMES}][가-힣]{1,2})(?=\\s?${TITLES})`, 'g'),
      group: 1,
      accept: () => ({ C: 1 }),
    },
    {
      type: 'HEALTH',
      regex: new RegExp(HEALTH_WORDS.map(escapeRegExp).join('|'), 'g'),
      accept: () => ({ C: 2 }),
    },
  ];

  // ---------------------------------------------------------------------------
  // 정규화 (탐지 5단계 중 1단계)
  // ---------------------------------------------------------------------------

  // 여러 가지 가로줄(하이픈·대시·빼기)을 '-' 하나로 통일한다
  const DASHES = /[‐‑‒–—―−﹘﹣]/;
  // 화면에 안 보이는 글자(폭 0 공백 등)는 지운다: "010​1234-5678" 같은 우회 방지
  const INVISIBLE = /[​‌‍⁠﻿­]/;
  // 특수 공백(줄바꿈 없는 공백, 전각 공백 등)은 보통 띄어쓰기로
  const SPACES = /[  -   　]/;

  /**
   * 탐지하기 쉬운 글로 바꾸고, 바뀐 글의 각 글자가 원문 몇 번째 글자였는지 함께 돌려준다.
   * - 전각 영문·숫자·기호(０１０, ＠) → 반각
   * - 여러 가지 대시(– — − 등) → '-'
   * - 숫자 사이 하이픈 앞뒤 공백 제거: "010 - 1234" → "010-1234"
   * - 보이지 않는 글자 삭제, 특수 공백 → ' '
   * 글자 수가 줄어들 수 있으므로 위치는 반드시 index로 원문 위치로 되돌려 쓴다.
   * @param {string} text
   * @returns {{text:string, index:number[]}}  index[i] = 바뀐 글 i번째 글자의 원문 위치 (index[길이] = 원문 길이)
   */
  function normalize(text) {
    const chars = [];
    const index = [];
    for (let i = 0; i < text.length; i++) {
      let ch = text[i];
      const code = ch.charCodeAt(0);
      if (INVISIBLE.test(ch)) continue;
      if (code >= 0xff01 && code <= 0xff5e) ch = String.fromCharCode(code - 0xfee0);
      else if (DASHES.test(ch)) ch = '-';
      else if (SPACES.test(ch)) ch = ' ';
      chars.push(ch);
      index.push(i);
    }

    // 숫자 사이의 '-' 앞뒤 공백(줄바꿈 제외)을 지운다
    const isDigit = (c) => c >= '0' && c <= '9';
    const drop = new Array(chars.length).fill(false);
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] !== '-') continue;
      let a = i - 1;
      while (a >= 0 && (chars[a] === ' ' || chars[a] === '\t')) a--;
      let b = i + 1;
      while (b < chars.length && (chars[b] === ' ' || chars[b] === '\t')) b++;
      if (a < 0 || b >= chars.length || !isDigit(chars[a]) || !isDigit(chars[b])) continue;
      for (let k = a + 1; k < i; k++) drop[k] = true;
      for (let k = i + 1; k < b; k++) drop[k] = true;
    }

    let out = '';
    const outIndex = [];
    for (let i = 0; i < chars.length; i++) {
      if (drop[i]) continue;
      out += chars[i];
      outIndex.push(index[i]);
    }
    outIndex.push(text.length);
    return { text: out, index: outIndex };
  }

  // ---------------------------------------------------------------------------
  // 탐지
  // ---------------------------------------------------------------------------

  /**
   * 글에서 개인정보를 찾는다.
   * @param {string} text
   * @param {{customWords?: string[], ablation?: 'regex'|'validate'|'full'}} options
   *   customWords: 사용자가 등록한 "지키고 싶은 정보"
   *   ablation:    비교 실험 E1(PPT 17쪽)용. 평소에는 넘기지 않는다 (= 'full')
   *     'regex'    정규식만: 검증·문맥에서 탈락하는 후보도 확신도 1로 받아들이고, 문맥 가중도 하지 않는다
   *     'validate' 정규식 + 검증: 문맥 가중(4단계)만 끈다
   *     'full'     정규식 + 검증 + 문맥 (실제 동작)
   * @returns {Array<{id:string,type:string,label:string,level:number,S:number,C:number,score:number,scoreText:string,start:number,end:number,value:string,confidence:string}>}
   */
  function detect(text, options = {}) {
    if (!text) return [];
    const candidates = [];
    // 규칙은 정규화한 글(norm)에서 돌리고, 찾은 위치는 원문 위치로 되돌린다
    const { text: norm, index } = normalize(text);
    const ablation = options.ablation || 'full';
    const add = (type, nStart, nEnd, extra) => {
      const start = index[nStart];
      const end = index[nEnd - 1] + 1;
      candidates.push({ type, start, end, value: text.slice(start, end), ...extra });
    };

    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let m;
      while ((m = rule.regex.exec(norm)) !== null) {
        if (m[0].length === 0) {
          rule.regex.lastIndex++;
          continue;
        }
        let ok = rule.accept(m, norm);
        // E1 실험 'regex' 모드: 검증·문맥 조건에서 탈락했어도 "형식만 일치(C=1)"로 받아들인다
        if (!ok && ablation === 'regex') ok = { C: 1 };
        if (!ok) continue;
        const value = rule.group ? m[rule.group] : m[0];
        const start = rule.group ? m.index + m[0].indexOf(value) : m.index;
        // 4단계 문맥 가중: 정규화한 글(norm) 기준 위치로 앞뒤 단어를 본다
        const cx = ablation === 'full' ? applyContext(rule.type, ok.C, norm, start, start + value.length) : { C: ok.C };
        add(rule.type, start, start + value.length, { kind: ok.kind, ...cx });
      }
    }

    // 사용자 등록 단어 (등록한 단어도 같은 방식으로 정규화해서 찾는다)
    for (const word of options.customWords || []) {
      const w = normalize(word.trim()).text;
      if (!w) continue;
      const re = new RegExp(escapeRegExp(w), 'g');
      let m;
      while ((m = re.exec(norm)) !== null) {
        add('CUSTOM', m.index, m.index + w.length, { C: 2 });
      }
    }

    // TODO(모델): 한국어 개체명 인식 모델 결과를 여기에 추가한다.
    // candidates.push(...detectNamesWithModel(text));

    const kept = resolveOverlaps(candidates);
    // 이름 후보 곁에 다른 개인정보(가리기 권장 이상)가 있는지: 있으면 이유 문구를 바꾼다
    const hasOtherPII = kept.some((c) => c.type !== 'NAME' && scoreOf(c.type, c.C).level !== LEVEL.WARN);

    return kept.map((c, i) => {
      const t = TYPES[c.type];
      const sc = scoreOf(c.type, c.C);
      // 이름 후보가 다른 개인정보와 함께 나오면 이유 문구만 바꾼다 (단계는 점수대로)
      const withOthers = c.type === 'NAME' && hasOtherPII;
      return {
        id: `f${i}`,
        ...c,
        ...sc,
        confidence: C_NAME[c.C],
        label: c.kind ? `${t.label} · ${c.kind}` : t.label,
        reason: withOthers ? NAME_WITH_OTHERS.reason : t.reason,
        // 화면에 근거를 보여줄 때 쓰는 한 줄 (예: "민감도 2 × 확신도 1 = 2 → 전화번호는 최소 '가리기 권장'")
        scoreText: scoreTextOf(c.type, sc, c),
      };
    });
  }

  const LEVEL_NAME = { 1: '항상 가림', 2: '가리기 권장', 3: '경고만' };

  /** 점수 근거 문장. 하한선 때문에 단계가 올라갔으면 그 사실도 적는다 */
  function scoreTextOf(type, { S, C, score, level }, c = {}) {
    // 문맥 단서가 확신도를 바꿨으면 어떤 단어 때문인지 함께 보여준다
    const why = c.contextWord ? ` (주변 단어 '${c.contextWord}'${c.contextDir === 'minus' ? '로 확신도 낮춤' : ''})` : '';
    const base = `민감도 ${S} × 확신도 ${C} = ${score}${why}`;
    return levelFromScore(score) === level ? `${base} → ${LEVEL_NAME[level]}` : `${base} → ${TYPES[type].label}는 최소 '${LEVEL_NAME[level]}'`;
  }

  /** 경고 창에서 처음에 체크해 둘 항목: 반드시 가림 + 가리기 권장 (경고는 해제 상태) */
  function defaultSelected(findings) {
    return findings.filter((f) => f.level !== LEVEL.WARN).map((f) => f.id);
  }

  /** 겹치는 후보가 있으면 우선순위가 높은 유형만 남긴다 */
  function resolveOverlaps(candidates) {
    const rank = (t) => PRIORITY.indexOf(t);
    const sorted = [...candidates].sort((a, b) => rank(a.type) - rank(b.type) || a.start - b.start || b.end - a.end);
    const kept = [];
    for (const c of sorted) {
      const overlaps = kept.some((k) => c.start < k.end && k.start < c.end);
      if (!overlaps) kept.push(c);
    }
    return kept.sort((a, b) => a.start - b.start);
  }

  // ---------------------------------------------------------------------------
  // 가리기 / 되돌리기
  // ---------------------------------------------------------------------------

  /**
   * 자리표시 모양: [태그 + 번호]. 태그는 숫자·공백·대괄호가 아닌 1~10글자 (예: [전화1], [면허번호2])
   */
  const PLACEHOLDER_IN_TEXT = /\[[^\[\]\s\d]{1,10}?\d+\]/g;

  /**
   * "같은 값"인지 비교할 열쇠. 겉모양이 달라도 같은 정보면 같은 열쇠가 나온다.
   * - 숫자·구분자만 있는 값(전화·카드·주민번호 등)은 숫자만 남긴다: 010-1234-5678 = 01012345678 = ０１０ 1234 5678
   * - 그 밖의 값은 정규화 후 앞뒤 공백을 지우고 소문자로: Minsu@Example.com = minsu@example.com
   */
  function valueKey(value) {
    const n = normalize(String(value)).text.trim();
    if (/^[\d\s.\-()+]+$/.test(n) && onlyDigits(n).length >= 7) return `#${onlyDigits(n)}`;
    return n.toLowerCase();
  }

  /**
   * 자리표시를 나눠 주는 담당. 글·사진·문서가 모두 이것을 거쳐서 번호 규칙이 하나로 유지된다.
   * @param {Object} map  {자리표시: 원래값} — 새 자리표시가 생기면 여기에 추가된다
   * @param {string} [sourceText]  가릴 원문. 원문에 이미 [전화1] 같은 글자가 있으면 그 번호는 건너뛴다
   *                               (그래야 복원할 때 사용자가 직접 쓴 글자가 엉뚱한 값으로 바뀌지 않는다)
   */
  function createAssigner(map, sourceText = '') {
    const keyToPh = new Map(); // 값 열쇠 → 자리표시
    const used = new Set(); // 쓸 수 없는 자리표시 (이미 map에 있거나 원문에 글자로 있는 것)
    for (const [ph, val] of Object.entries(map)) {
      keyToPh.set(valueKey(val), ph);
      used.add(ph);
    }
    for (const ph of String(sourceText).match(PLACEHOLDER_IN_TEXT) || []) used.add(ph);

    return function assign(type, value) {
      const key = valueKey(value);
      const found = keyToPh.get(key);
      if (found) return found; // 같은 값은 같은 자리표시
      const tag = TYPES[type] ? TYPES[type].tag : '보호';
      let n = 1;
      while (used.has(`[${tag}${n}]`)) n++; // 비어 있는 가장 작은 번호
      const ph = `[${tag}${n}]`;
      used.add(ph);
      keyToPh.set(key, ph);
      map[ph] = value; // 복원할 때는 사용자가 쓴 원래 모양 그대로 보여준다
      return ph;
    };
  }

  /**
   * 선택한 탐지 결과를 자리표시로 바꾼다. 같은 값(겉모양이 달라도)은 같은 자리표시를 쓴다.
   * selectedIds를 주면 그 항목만 가린다. 항상 가림(1등급)도 사용자가 확인 후 풀었다면 가리지 않는다.
   * selectedIds를 생략하면 1·2등급을 가린다.
   * @param {string} text
   * @param {Array} findings  detect() 결과
   * @param {Set<string>|string[]} selectedIds  가릴 항목 id (생략하면 1·2등급 전부)
   * @param {Object} existingMap  이전 대화에서 쓴 {자리표시: 원래값} (번호를 이어서 매긴다). 직접 바꾸지 않는다
   * @returns {{masked:string, map:Object}}
   */
  function mask(text, findings, selectedIds, existingMap = {}) {
    const selected = selectedIds ? new Set(selectedIds) : null;
    const targets = findings
      .filter((f) => (selected ? selected.has(f.id) : f.level !== LEVEL.WARN))
      .sort((a, b) => a.start - b.start);

    const map = { ...existingMap }; // 인자로 받은 map은 그대로 두고 복사본을 늘린다
    const assign = createAssigner(map, text);

    let out = '';
    let cursor = 0;
    for (const f of targets) {
      out += text.slice(cursor, f.start);
      out += assign(f.type, f.value);
      cursor = f.end;
    }
    out += text.slice(cursor);
    return { masked: out, map };
  }

  // ---------------------------------------------------------------------------
  // 위치가 있는 글자(사진 OCR 단어, PDF 글자 조각)에서 찾기
  // ---------------------------------------------------------------------------

  /**
   * 위치 정보가 있는 글자 조각들을 이어 붙여 검사하고, 찾은 항목마다 가릴 상자를 계산한다.
   * 조각의 일부만 개인정보이면 글자 수 비율로 가로 위치를 나눈다.
   *
   * [OCR 띄어 읽기 보완] OCR은 한글을 "서 울 특별시 관 악 로"처럼 한 글자씩 떼어 읽을 때가 많고,
   * 글자 사이 간격이 실제 띄어쓰기 간격과 거의 같아서 간격만으로는 다시 붙일 수 없다.
   * 그래서 (1) 원래 글로 한 번 검사하고, (2) 한 글자짜리 한글 조각을 이웃과 붙인 글로 한 번 더 검사한 뒤,
   * 두 번째 검사가 더 넓게 찾은 것(예: "101동 1203호" → 주소 전체)으로 바꾸거나 빠진 것을 보탠다.
   * 첫 번째 검사 결과는 그대로 두므로, 원래 잘 찾던 항목이 사라지지 않는다.
   *
   * @param {Array<{text:string, box:{x0,y0,x1,y1}, sep?:string}>} tokens  sep: 이 조각 뒤에 붙일 구분자(' ', '', '\n')
   * @returns {Array} detect() 결과 + boxes: [{x0,y0,x1,y1}]  (start·end는 검사에 쓴 이어 붙인 글 기준)
   */
  function detectInTokens(tokens, options = {}) {
    const first = findInTokens(tokens, options);
    const joined = joinSingleHangul(tokens);
    let kept = first;
    if (joined) {
      kept = [...first];
      for (const f of findInTokens(joined, options)) {
        // 이미 찾은 항목 안에 들어가면 보탤 것이 없다
        if (kept.some((k) => isSubsetOf(f.tokenIds, k.tokenIds))) continue;
        // 같은 종류를 더 넓게 찾았으면 좁은 쪽을 뺀다 (예: "101동 1203호" → 주소 전체)
        kept = kept.filter((k) => !(k.type === f.type && isSubsetOf(k.tokenIds, f.tokenIds)));
        kept.push(f);
      }
      kept.sort((a, b) => a.tokenIds[0] - b.tokenIds[0]);
    }
    return kept.map(({ tokenIds, ...f }, i) => ({ ...f, id: `f${i}` }));
  }

  /** 한 글자짜리 한글 조각 */
  const SINGLE_HANGUL = /^[가-힣]$/;

  /**
   * 한 글자짜리 한글 조각을 같은 줄의 이웃(한글·숫자로 끝나거나 시작하는 조각)과 띄어쓰기 없이 붙인다.
   * 예: 서|울|특별시 → "서울특별시", 관|악|로|1 → "관악로1", 101|동 → "101동"
   * @returns {Array|null} sep만 바꾼 새 조각 목록. 바꿀 것이 없으면 null
   */
  function joinSingleHangul(tokens) {
    let changed = false;
    const out = tokens.map((t, i) => {
      const next = tokens[i + 1];
      const sep = t.sep === undefined ? ' ' : t.sep;
      if (!next || sep !== ' ') return t; // 줄바꿈('\n')이나 이미 붙은('') 곳은 그대로
      const single = SINGLE_HANGUL.test(t.text) || SINGLE_HANGUL.test(next.text);
      if (single && /[가-힣0-9]$/.test(t.text) && /^[가-힣0-9]/.test(next.text)) {
        changed = true;
        return { ...t, sep: '' };
      }
      return t;
    });
    return changed ? out : null;
  }

  /** a의 조각 번호가 모두 b 안에 있는지 */
  const isSubsetOf = (a, b) => a.every((x) => b.includes(x));

  /** 조각들을 이어 붙여 한 번 검사하고, 항목마다 상자와 걸친 조각 번호(tokenIds)를 붙인다 */
  function findInTokens(tokens, options) {
    let text = '';
    const spans = [];
    tokens.forEach((t, i) => {
      spans.push({ start: text.length, end: text.length + t.text.length, t, i });
      text += t.text + (t.sep === undefined ? ' ' : t.sep);
    });
    return detect(text, options).map((f) => {
      const parts = [];
      const tokenIds = [];
      for (const sp of spans) {
        const s = Math.max(f.start, sp.start);
        const e = Math.min(f.end, sp.end);
        if (s >= e) continue;
        tokenIds.push(sp.i);
        // 한글은 넓고 영문·숫자는 좁으므로 글자 폭을 어림해 가로 위치를 나눈다
        const str = sp.t.text;
        const measure = sp.t.widthOf || textWidth; // 실제 글꼴로 잴 수 있으면 그 값을 쓴다
        const total = measure(str) || 1;
        const { x0, y0, x1, y1 } = sp.t.box;
        const w = x1 - x0;
        const from = measure(str.slice(0, s - sp.start)) / total;
        const to = measure(str.slice(0, e - sp.start)) / total;
        // 조각의 일부만 가릴 때는 글자 폭이 어림값이라 경계가 어긋날 수 있다 (실제로 ":900101-…"의 '9'가 삐져나옴).
        // 잘린 쪽을 글자 반 칸(높이의 절반)만큼 넉넉하게 덮되, 이 조각 밖으로는 넘어가지 않는다.
        const slack = (y1 - y0) * 0.5;
        const px0 = from > 0 ? Math.max(x0, x0 + w * from - slack) : x0 + w * from;
        const px1 = to < 1 ? Math.min(x1, x0 + w * to + slack) : x0 + w * to;
        parts.push({ x0: px0, x1: px1, y0, y1 });
      }
      // 같은 줄(세로로 겹치는) 조각끼리 하나의 상자로 합친다
      const boxes = [];
      for (const p of parts) {
        const same = boxes.find((b) => p.y0 < b.y1 && b.y0 < p.y1);
        if (same) {
          same.x0 = Math.min(same.x0, p.x0);
          same.x1 = Math.max(same.x1, p.x1);
          same.y0 = Math.min(same.y0, p.y0);
          same.y1 = Math.max(same.y1, p.y1);
        } else boxes.push({ ...p });
      }
      return { ...f, boxes, tokenIds };
    });
  }

  /** 표의 '이름' 칸 값이 한국 이름처럼 보이는지 (흔한 성씨 + 1~3글자, 합계·비고 같은 말 제외) */
  const NOT_NAMES = new Set(['합계', '소계', '총계', '평균', '비고', '없음', '미정', '기타', '담당', '공석', '미상', '본인', '대표', '전체', '이름', '성명']);
  function looksLikeKoreanName(str) {
    const t = (str || '').trim();
    return /^[가-힣]{2,4}$/.test(t) && SURNAMES.includes(t[0]) && !NOT_NAMES.has(t);
  }

  /** 글자 폭 어림값: 한글·한자 1, 영문 대문자·숫자 0.6, 그 밖 0.5, 띄어쓰기 0.3 */
  function textWidth(str) {
    let w = 0;
    for (const ch of str) w += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : /\s/.test(ch) ? 0.3 : /[A-Z0-9@%#&]/.test(ch) ? 0.6 : 0.5;
    return w;
  }

  /**
   * OCR 결과(줄 → 단어)를 detectInTokens용 조각으로 바꾼다.
   * OCR은 한글을 "판 교 역 로"처럼 글자마다 끊어 읽기도 해서, 단어 사이 실제 간격으로 띄어쓰기를 다시 정한다.
   */
  function tokensFromOcrLines(lines) {
    const tokens = [];
    for (const line of lines || []) {
      const ws = line.words;
      ws.forEach((w, i) => {
        let sep = '\n';
        const next = ws[i + 1];
        if (next) {
          const h = Math.max(1, w.bbox.y1 - w.bbox.y0, next.bbox.y1 - next.bbox.y0);
          sep = next.bbox.x0 - w.bbox.x1 < h * 0.28 ? '' : ' ';
        }
        tokens.push({ text: w.text, box: w.bbox, sep });
      });
    }
    return tokens;
  }

  /**
   * 값 하나에 붙일 자리표시를 정한다. 사진·문서에서도 글과 같은 번호 체계를 쓰기 위한 함수.
   * map은 {자리표시: 원래값} 이며, 새 자리표시가 생기면 map에 추가된다. (mask와 같은 createAssigner를 쓴다)
   * @param {string} [sourceText]  그 값이 들어 있던 원문 (있으면 원문에 글자로 있는 자리표시 번호를 피한다)
   */
  function placeholderFor(type, value, map, sourceText = '') {
    return createAssigner(map, sourceText)(type, value);
  }

  // ---------------------------------------------------------------------------
  // 되돌리기 (AI 답변 속 자리표시 → 내 화면에서만 원래 값)
  // ---------------------------------------------------------------------------

  /**
   * AI가 자리표시를 조금 바꿔 써도 알아보는 정규식.
   * - 마크다운 이스케이프: \[전화1\]   (AI가 대괄호 앞에 역슬래시를 붙이는 경우)
   * - 전각 대괄호:        ［전화1］
   * - 안쪽 띄어쓰기:      [전화 1], [ 전화1 ]
   * 태그(1)와 번호(2)를 나눠 읽어 [태그번호] 모양으로 맞춘 뒤 map에서 찾는다.
   */
  const LOOSE_PLACEHOLDER = /\\?[\[［][ \t]*([^\[\]［］\s\d\\]{1,10}?)[ \t]*(\d+)[ \t]*\\?[\]］]/g;

  /**
   * 글 속에서 map에 있는 자리표시를 모두 찾는다. map에 없는 것(사용자가 직접 쓴 [전화1] 등)은 건너뛴다.
   * @returns {Array<{start:number, end:number, placeholder:string, value:string}>}  start·end는 글에서 실제로 차지한 범위 (역슬래시·띄어쓰기 포함)
   */
  function findPlaceholders(text, map) {
    const out = [];
    if (!text || !map) return out;
    for (const m of String(text).matchAll(LOOSE_PLACEHOLDER)) {
      const placeholder = `[${m[1]}${m[2]}]`;
      if (!(placeholder in map)) continue;
      out.push({ start: m.index, end: m.index + m[0].length, placeholder, value: map[placeholder] });
    }
    return out;
  }

  /** 자리표시를 원래 값으로 되돌린다 (내 화면 표시용) */
  function restore(text, map) {
    if (!text || !map) return text;
    let out = '';
    let last = 0;
    for (const p of findPlaceholders(text, map)) {
      out += text.slice(last, p.start) + p.value;
      last = p.end;
    }
    return out + text.slice(last);
  }

  /**
   * 화면의 글자 조각 여러 개(이웃한 글자 노드들)에 걸친 자리표시까지 되돌리는 계획을 세운다.
   * 스트리밍 답변이나 서식 때문에 "[전" + "화1]"처럼 노드가 나뉘어도 복원할 수 있게 하려는 것이다.
   * 화면(DOM)은 건드리지 않고 "각 조각을 무엇으로 바꿀지"만 계산한다 → Node 시험에서도 확인할 수 있다.
   *
   * 규칙: 자리표시가 시작한 조각에 원래 값 전체를 넣고, 뒤 조각에 걸쳐 있던 부분은 지운다.
   *
   * @param {string[]} segments  이웃한 글자 노드들의 글 (순서대로)
   * @param {Object} map  {자리표시: 원래값}
   * @returns {null | Array<{masked:string, restored:string, maskedSpans:number[][], restoredSpans:number[][]}>}
   *          바꿀 것이 없으면 null. 있으면 조각마다 [원래 글, 바꾼 글, 각 글에서 밑줄 칠 범위]
   */
  function planRestore(segments, map) {
    const joined = segments.join('');
    const found = findPlaceholders(joined, map);
    if (!found.length) return null;

    const plan = [];
    let offset = 0; // 이 조각이 joined에서 시작하는 위치
    for (const seg of segments) {
      const segStart = offset;
      const segEnd = offset + seg.length;
      let restored = '';
      let cursor = segStart; // joined 기준, 아직 옮겨 적지 않은 첫 글자
      const maskedSpans = [];
      const restoredSpans = [];
      for (const p of found) {
        if (p.end <= segStart || p.start >= segEnd) continue; // 이 조각과 겹치지 않음
        // 가림 보기일 때 밑줄 칠 범위: 이 조각 안에 들어온 자리표시 부분
        maskedSpans.push([Math.max(p.start, segStart) - segStart, Math.min(p.end, segEnd) - segStart]);
        if (p.start >= segStart) {
          // 자리표시가 이 조각에서 시작 → 앞 글을 옮기고 원래 값 전체를 넣는다
          restored += joined.slice(cursor, p.start);
          restoredSpans.push([restored.length, restored.length + p.value.length]);
          restored += p.value;
        }
        // 이 조각 안에 있던 자리표시 부분은 건너뛴다 (앞 조각에서 이미 원래 값을 넣었음)
        cursor = Math.min(p.end, segEnd);
      }
      restored += joined.slice(cursor, segEnd);
      plan.push({ masked: seg, restored, maskedSpans, restoredSpans });
      offset = segEnd;
    }
    return plan;
  }

  const api = { LEVEL, TYPES, NAME_WITH_OTHERS, levelFromScore, scoreOf, detect, normalize, mask, restore, findPlaceholders, planRestore, defaultSelected, placeholderFor, detectInTokens, tokensFromOcrLines, looksLikeKoreanName, _internal: { valueKey, luhnOk, rrnChecksumOk, isValidBirth, isLeapYear } };

  export const AIGateDetector = api;
  export default api;
