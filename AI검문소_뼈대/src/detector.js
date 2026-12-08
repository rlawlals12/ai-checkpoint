/**
 * 모듈 ③ 탐지 — 글 속 개인정보·비밀키 찾기
 * 담당: A (신민혁)
 *
 * 2주차 PPT 8쪽: 정규화 → 후보 추출(정규식) → 검증(체크섬·Luhn·날짜) → 문맥 가중 → 병합
 * 규칙 하나 = RULES 배열의 항목 하나. 규칙마다 tests/detector.test.js에 시험을 같이 만든다.
 */
(function (root) {
  'use strict';

  /**
   * 규칙 목록
   * - type: 종류 이름 (policy.js의 표와 맞춰야 함)
   * - regex: 후보를 찾는 정규식 (g 플래그 필수)
   * - verify(match): 진짜인지 확인 (체크섬 등). 아니면 false
   */
  const RULES = [
    // [임시] 전화번호 하나만 넣어 둠 — 뼈대가 끝까지 이어지는지 확인용
    { type: 'PHONE', regex: /01[016789]-?\d{3,4}-?\d{4}/g, verify: () => true },

    // TODO(A): 주민등록번호 RRN  — 생년월일 유효성 + 체크섬 (2020.10 이후 발급분은 체크섬 불일치 가능 → 버리지 말고 확신도만 낮춤)
    // TODO(A): 카드번호 CARD     — 13~19자리 + Luhn 검사
    // TODO(A): 계좌번호 ACCOUNT  — '은행·계좌' 문맥이 있을 때만
    // TODO(A): 이메일 EMAIL
    // TODO(A): 운전면허 DRIVER / 여권 PASSPORT
    // TODO(A): 주소 ADDRESS     — 시·도 + 시·군·구 + 도로명/지번 + 상세주소
    // TODO(A): 비밀키 SECRET    — sk-, ghp_, AKIA, AIza, 개인 키 블록, URL 속 비밀번호, PASSWORD=
    // TODO(A, W3): 이름 NAME     — 문맥 탐지 (W3)
  ];

  /**
   * 글을 정리한다 (전각 → 반각, 보이지 않는 글자 제거 등)
   * @param {string} text
   * @returns {string}
   */
  function normalize(text) {
    // TODO(A): 전각 숫자·하이픈 바꾸기, 제로폭 문자 제거
    return text;
  }

  /**
   * 글에서 개인정보를 찾는다.
   * @param {string} text
   * @returns {import('./types').Finding[]}  level·reason은 아직 비어 있음 (policy.js가 채움)
   */
  function detect(text) {
    const t = normalize(text);
    const found = [];
    for (const rule of RULES) {
      for (const m of t.matchAll(rule.regex)) {
        if (!rule.verify(m)) continue;
        found.push({ type: rule.type, value: m[0], start: m.index, end: m.index + m[0].length });
      }
    }
    // TODO(A): 겹치는 후보 정리 (우선순위가 높은 것만 남기기)
    return found.sort((a, b) => a.start - b.start).map((f, i) => ({ id: `f${i}`, ...f }));
  }

  /**
   * 위치 정보가 있는 글자 조각(사진 OCR 결과)에서 찾고, 찾은 항목마다 가릴 상자를 계산한다.
   * image.js가 부른다.
   * @param {Array<{text:string, box:{x0,y0,x1,y1}}>} tokens
   * @returns {import('./types').Finding[]}  boxes가 채워진 결과
   */
  function detectInTokens(tokens) {
    // TODO(A): 조각을 이어 붙여 detect() 하고, 찾은 범위에 해당하는 조각들의 상자를 합치기
    return [];
  }

  root.AIGate.detector = { RULES, normalize, detect, detectInTokens };
  if (typeof module !== 'undefined') module.exports = root.AIGate.detector;
})(typeof globalThis !== 'undefined' ? globalThis : this);
