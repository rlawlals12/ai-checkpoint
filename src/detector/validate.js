/**
 * 검증 함수 (탐지 5단계 중 3단계)
 * 숫자 규칙으로 진짜 번호인지 계산한다: 주민번호 생년월일·체크섬, 카드 Luhn, 면허 지역 코드.
 * 다른 파일을 부르지 않는다.
 */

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

export { isLeapYear, isValidBirth, isValidDriverRegion, rrnChecksumOk, luhnOk, isRepeatedDigit, onlyDigits, escapeRegExp, hasKeywordNear };
