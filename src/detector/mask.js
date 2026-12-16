/**
 * 가리기: 찾은 값을 [전화1] 같은 자리표시로 바꾼다.
 * 같은 값(겉모양이 달라도)은 같은 자리표시 — 글·사진·문서가 모두 createAssigner를 거친다.
 */

import { LEVEL, TYPES } from './types.js';
import { onlyDigits } from './validate.js';
import { normalize } from './normalize.js';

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

  // 바꿀 자리 목록. 숨은 글자·명령형 문구는 자리표시 대신 지운다(빈 글).
  // 숨은 글자는 여러 곳에 흩어져 있을 수 있어 ranges의 위치를 하나씩 지운다.
  const edits = [];
  for (const f of targets) {
    if (!REMOVE_TYPES.has(f.type)) {
      edits.push({ start: f.start, end: f.end, f });
      continue;
    }
    for (const [s, e] of f.ranges || [[f.start, f.end]]) {
      // 문구를 통째로 빼면 띄어쓰기가 두 칸 남으므로, 앞이 공백(또는 글 맨 앞)이면 뒤 공백 하나도 같이 지운다
      const trim = f.type === 'INJECTION' && /[ \t]/.test(text[e] || '') && (s === 0 || /\s/.test(text[s - 1]));
      edits.push({ start: s, end: trim ? e + 1 : e, remove: true });
    }
  }
  edits.sort((a, b) => a.start - b.start || b.end - a.end);

  let out = '';
  let cursor = 0;
  for (const ed of edits) {
    // 앞에서 이미 바꾼 자리와 겹치면 건너뛴다 (예: 비밀키 안에 끼어 있던 숨은 글자는 비밀키 자리표시가 함께 덮는다)
    if (ed.start < cursor) continue;
    out += text.slice(cursor, ed.start) + (ed.remove ? '' : assign(ed.f.type, ed.f.value));
    cursor = ed.end;
  }
  out += text.slice(cursor);
  return { masked: out, map };
}

/** 자리표시로 바꾸지 않고 지우는 종류 (숨은 글자, 명령형 문구) */
const REMOVE_TYPES = new Set(['HIDDEN', 'INJECTION']);

/**
 * 값 하나에 붙일 자리표시를 정한다. 사진·문서에서도 글과 같은 번호 체계를 쓰기 위한 함수.
 * map은 {자리표시: 원래값} 이며, 새 자리표시가 생기면 map에 추가된다. (mask와 같은 createAssigner를 쓴다)
 * @param {string} [sourceText]  그 값이 들어 있던 원문 (있으면 원문에 글자로 있는 자리표시 번호를 피한다)
 */
function placeholderFor(type, value, map, sourceText = '') {
  return createAssigner(map, sourceText)(type, value);
}

export { PLACEHOLDER_IN_TEXT, valueKey, createAssigner, mask, REMOVE_TYPES, placeholderFor };
