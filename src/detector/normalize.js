/**
 * 정규화 (탐지 5단계 중 1단계)
 * 전각 → 반각, 여러 가지 대시 → '-', 보이지 않는 글자 삭제. 바뀐 글의 원문 위치도 함께 돌려준다.
 * 다른 파일을 부르지 않는다.
 */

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

export { normalize };
