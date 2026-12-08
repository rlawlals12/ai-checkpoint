/**
 * AI 검문소 - 공통 약속 (모든 모듈이 함께 쓰는 데이터 모양)
 * 담당: 전원 (바꿀 때는 팀 합의 후 docs/함수_설명서.md도 같이 고친다)
 *
 * 2주차 PPT 7쪽: "함수 설명서 + 임시 함수를 먼저 공개해 3명이 동시에 개발"
 * → 여기 적힌 모양만 지키면 각자 맡은 파일을 따로 개발해도 서로 맞물린다.
 */
(function (root) {
  'use strict';

  /** 위험도 3단계 (PPT 3쪽) */
  const LEVEL = {
    ALWAYS: 1, // 항상 가림: 미리 가리고 잠금, 풀려면 확인 한 번 더 (주민번호·카드·계좌·비밀키)
    RECOMMEND: 2, // 가리기 권장: 가린 상태로 제안, 1클릭 해제 (전화·이메일·주소·GPS)
    WARN: 3, // 경고만: 표시만, 원하면 1클릭으로 가림 (이름 후보·숨은 글자·위험 명령)
  };

  /**
   * @typedef {Object} Finding  찾은 항목 하나
   * @property {string} id        항목 번호 (예: 'f0')
   * @property {string} type      종류 (예: 'PHONE', 'RRN', 'NAME' …)
   * @property {string} value     찾은 원래 값 (예: '010-1234-5678')
   * @property {number} start     글 안에서 시작 위치
   * @property {number} end       글 안에서 끝 위치 (end 글자는 포함 안 함)
   * @property {number} [level]   위험도 (policy.js가 채움)
   * @property {string} [reason]  가린 이유 한 줄 (policy.js가 채움)
   * @property {Array<{x0:number,y0:number,x1:number,y1:number}>} [boxes]  사진 속 위치 (image.js가 채움)
   */

  /**
   * @typedef {Object} Payload  가로챈 내용 (collector.js가 만듦)
   * @property {'text'|'files'} kind
   * @property {string} [text]        kind가 text일 때 입력창 글
   * @property {File[]} [files]       kind가 files일 때 올리려던 파일
   * @property {HTMLElement} [editor] 입력창 요소
   */

  /**
   * @typedef {Object} ReviewResult  확인 화면 결과 (ui.js가 돌려줌)
   * @property {'mask'|'cancel'} action
   * @property {string[]} selectedIds  가리기로 한 항목 id
   */

  /** 모든 모듈이 여기에 자기 함수를 등록한다: AIGate.detector, AIGate.ui … */
  root.AIGate = root.AIGate || {};
  root.AIGate.LEVEL = LEVEL;
  root.AIGate.log = (...args) => console.info('[AI 검문소]', ...args);
})(globalThis);
