/**
 * 모듈 ⑥ 정화(글 부분) — 찾은 값을 [전화1] 같은 자리표시로 바꾸기
 * 담당: A (신민혁)
 *
 * 규칙: 같은 값은 항상 같은 번호 (AI가 문맥을 이해하도록)
 * 대응표(map)는 탭 메모리에만 두고 저장하지 않는다 (탭 닫으면 삭제).
 */
(function (root) {
  'use strict';

  /**
   * 고른 항목을 자리표시로 바꾼다.
   * @param {string} text
   * @param {import('./types').Finding[]} findings
   * @param {string[]} selectedIds  가릴 항목 id
   * @param {Object<string,string>} map  지금까지의 {자리표시: 원래값}
   * @returns {{masked:string, map:Object<string,string>}}
   */
  function mask(text, findings, selectedIds, map = {}) {
    // [임시 구현] 기본 동작만. TODO(A): 이전 대화 번호 이어 쓰기 시험, 겹침 처리
    const out = { ...map };
    const chosen = findings.filter((f) => selectedIds.includes(f.id)).sort((a, b) => a.start - b.start);
    let result = '';
    let cursor = 0;
    for (const f of chosen) {
      result += text.slice(cursor, f.start) + placeholderFor(f, out);
      cursor = f.end;
    }
    return { masked: result + text.slice(cursor), map: out };
  }

  /** 값 하나의 자리표시를 정한다 (이미 있으면 같은 번호) */
  function placeholderFor(f, map) {
    for (const [ph, v] of Object.entries(map)) if (v === f.value) return ph;
    const tag = root.AIGate.policy.tagOf(f.type);
    const n = Object.keys(map).filter((ph) => ph.startsWith(`[${tag}`)).length + 1;
    const ph = `[${tag}${n}]`;
    map[ph] = f.value;
    return ph;
  }

  /**
   * 글 속 자리표시를 원래 값으로 되돌린다 (답변 복원에 사용)
   * @param {string} text
   * @param {Object<string,string>} map
   * @returns {string}
   */
  function unmask(text, map) {
    return text.replace(/\[[^\[\]\s]{1,10}?\d+\]/g, (ph) => (ph in map ? map[ph] : ph));
  }

  root.AIGate.masker = { mask, unmask, placeholderFor };
})(globalThis);
