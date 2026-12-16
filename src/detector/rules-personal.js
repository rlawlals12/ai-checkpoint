/**
 * 개인정보 규칙 (탐지 5단계 중 2단계: 후보 추출)
 * 주민번호 · 면허 · 여권 · 카드 · 전화 · 이메일 · 계좌 · 주소 · 이름 후보 · 건강 정보
 * 규칙마다 regex(후보 찾기)와 accept(검증해서 확신도 C를 정함)가 있다.
 */

import { isValidBirth, isValidDriverRegion, rrnChecksumOk, luhnOk, isRepeatedDigit, onlyDigits, escapeRegExp, hasKeywordNear } from './validate.js';

const BANK_WORDS = /(계좌|은행|입금|송금|이체|국민|신한|우리|하나|농협|기업|카카오뱅크|케이뱅크|토스뱅크|새마을|우체국|수협|씨티|SC제일|부산은행|대구은행|경남은행|광주은행|전북은행|제주은행)/;
const PASSPORT_WORDS = /(여권|passport)/i;
const CARD_WORDS = /(카드|결제|신용|체크|card|visa|master)/i;
/**
 * 카드번호를 나눠 쓰는 묶음 모양 (자리 수). 계좌번호(6-2-6, 3-3-6, 4-3-6 등)와 구별하는 데 쓴다.
 * 4-4-4-4: 대부분의 카드 · 4-6-5: 아멕스 · 4-6-4: 다이너스 · 4-4-4-4-3: 19자리 카드
 */
const CARD_GROUPS = new Set(['4-4-4-4', '4-6-5', '4-6-4', '4-4-4-4-3', '4-4-4-1']);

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
 * 카드번호 판정 (CARD 규칙의 accept가 부른다)
 * @param {string} s     후보 글자 (숫자와 공백·하이픈)
 * @param {number} index 후보가 시작하는 위치 (주변 단어 확인용)
 * @param {string} text  정규화한 글 전체
 */
function judgeCard(s, index, text) {
  const digits = onlyDigits(s);
  if (digits.length < 13 || digits.length > 19) return null;
  if (isRepeatedDigit(digits)) return null; // 0000… 같은 채우기 숫자는 제외
  if (!luhnOk(digits)) return null;
  // [PR 9] 계좌번호도 10%쯤은 우연히 Luhn을 통과한다 (평가에서 발견).
  // 1) 카드번호 묶음 모양(4-4-4-4 등)이면 바로 카드로 본다
  const groups = s.split(/[ -]/).map((g) => g.length);
  const odd = groups.length > 1 && !CARD_GROUPS.has(groups.join('-'));
  if (!odd && groups.length > 1) return { C: 3 };
  // 2) 붙여 썼거나 낯선 묶음 모양인데 주변에 은행 단어만 있고 카드 단어는 없으면 계좌번호 규칙에 양보한다
  const near = (re) => hasKeywordNear(text, index, index + s.length, re);
  if (near(BANK_WORDS) && !near(CARD_WORDS)) return null;
  // 3) 낯선 묶음 모양은 버리지 않고 확신도만 낮춘다 (카드는 확신도와 상관없이 항상 가림)
  return { C: odd ? 2 : 3 };
}

export const PERSONAL_RULES = [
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
    // 앞에 다른 숫자(유효기간·전화번호)가 붙어 있어도 카드 모양을 찾는다: '12/27 4111 1111 1111 1111'
    // 미리보기((?=…))로 찾아서, 실패하면 숫자 묶음 하나만 건너뛰고 다음 묶음부터 다시 본다
    regex: /(?<!\d)(?=(\d{4}([ -])\d{4}\2\d{4}\2\d{4}|\d{4}([ -])\d{6}\3\d{5}|\d{15,16})(?!\d))\d+/gd,
    group: 1,
    accept: (m, text) => judgeCard(m[1], m.index, text),
  },
  {
    type: 'CARD',
    regex: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
    accept(m, text) {
      // 정규식은 뒤에 붙은 숫자 묶음(유효기간·CVC)까지 함께 잡을 수 있다: '4111 1111 1111 1111 12/27' → '…1111 12'
      // 그대로 검사해 실패하면 뒤쪽 묶음을 하나씩 떼어 내며 다시 검사하고, 줄였으면 length로 알려 준다 (detect.js)
      // 묶음 경계에서만 자른다 (붙여 쓴 숫자를 임의로 자르면 Luhn이 우연히 맞는 경우가 늘어난다)
      let s = m[0];
      for (;;) {
        const r = judgeCard(s, m.index, text);
        if (r) return s === m[0] ? r : { ...r, length: s.length };
        const cut = s.search(/[ -]\d+$/);
        if (cut <= 0) return null;
        s = s.slice(0, cut);
      }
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
    regex: new RegExp(`(?:이름|성명|성함)\\s*[:：]?\\s*([${SURNAMES}][가-힣]{1,2})(?![가-힣])`, 'gd'),
    group: 1,
    accept: () => ({ C: 2 }),
  },
  {
    type: 'NAME',
    // "김민수 씨", "박지은님", "이서연 대리"
    regex: new RegExp(`(?<![가-힣])([${SURNAMES}][가-힣]{1,2})(?=\\s?${TITLES})`, 'gd'),
    group: 1,
    accept: () => ({ C: 1 }),
  },
  {
    type: 'HEALTH',
    regex: new RegExp(HEALTH_WORDS.map(escapeRegExp).join('|'), 'g'),
    accept: () => ({ C: 2 }),
  },
];

export { BANK_WORDS, PASSPORT_WORDS, CARD_WORDS, CARD_GROUPS, SURNAMES, TITLES, ADDRESS_REGEX, HEALTH_WORDS };
