/**
 * 문맥 가중 (탐지 5단계 중 4단계)
 * 찾은 값 앞뒤 글자에 단서 단어가 있으면 확신도를 올리거나('계좌', '여권') 내린다('주문', '송장').
 */

import { PASSPORT_WORDS, CARD_WORDS } from './rules-personal.js';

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

export { CONTEXT_RANGE, NOT_PERSONAL_NUMBER, CONTEXT, applyContext };
