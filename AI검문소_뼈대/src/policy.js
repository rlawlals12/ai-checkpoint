/**
 * 모듈 ④ 판정 — 위험도 3단계와 이유 한 줄 정하기
 * 담당: A (신민혁)
 *
 * 2주차 PPT 3쪽 기준
 *   항상 가림: 주민번호 · 카드 · 계좌 · 비밀키
 *   가리기 권장: 전화 · 이메일 · 주소 · GPS
 *   경고만: 이름 후보 · 숨은 글자 · 위험 명령
 * PPT 8쪽: 위험도 = 민감도 S(1~3) × 확신도 C(1~3) → 6 이상 항상 / 3~5 권장 / 2 이하 경고
 */
(function (root) {
  'use strict';
  const L = root.AIGate.LEVEL;

  /** 종류별 기본 단계·자리표시 이름·이유 (TODO(A): 나머지 종류 채우기) */
  const TABLE = {
    PHONE: { level: L.RECOMMEND, tag: '전화', reason: '본인을 특정하거나 직접 연락할 수 있는 정보예요' },
    // RRN:     { level: L.ALWAYS,    tag: '주민번호', reason: '…' },
    // CARD:    { level: L.ALWAYS,    tag: '카드',     reason: '…' },
    // ACCOUNT: { level: L.ALWAYS,    tag: '계좌',     reason: '…' },
    // SECRET:  { level: L.ALWAYS,    tag: '비밀키',   reason: '…' },
    // EMAIL:   { level: L.RECOMMEND, tag: '이메일',   reason: '…' },
    // ADDRESS: { level: L.RECOMMEND, tag: '주소',     reason: '…' },
    // GPS:     { level: L.RECOMMEND, tag: 'GPS',      reason: '…' },
    // NAME:    { level: L.WARN,      tag: '이름',     reason: '…' },
  };

  /**
   * 찾은 항목에 단계(level)와 이유(reason)를 붙인다.
   * @param {import('./types').Finding[]} findings
   * @returns {import('./types').Finding[]}
   */
  function judge(findings) {
    // TODO(A): 민감도 × 확신도 점수로 바꾸기, 사용자 설정(위험도 재지정) 반영
    return findings.map((f) => {
      const row = TABLE[f.type] || { level: L.WARN, reason: '개인정보일 수 있어요' };
      return { ...f, level: row.level, reason: row.reason };
    });
  }

  /** 자리표시 이름 (예: PHONE → '전화' → [전화1]) */
  const tagOf = (type) => (TABLE[type] && TABLE[type].tag) || '보호';

  root.AIGate.policy = { TABLE, judge, tagOf };
})(globalThis);
