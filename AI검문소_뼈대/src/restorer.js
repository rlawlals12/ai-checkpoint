/**
 * 모듈 ⑦ 복원 — AI 답변 속 자리표시를 내 화면에서만 원래 값으로
 * 담당: A (신민혁)
 *
 * 2주차 PPT 9쪽
 *   이번 주: 답변이 다 나온 뒤 한 번 복원
 *   W3: 답변이 쪼개져 와도("[이" + "름1]") 버퍼링해서 복원
 * 주의: 입력창 안은 절대 바꾸지 않는다 (원래 값이 다시 전송되면 안 됨)
 */
(function (root) {
  'use strict';

  /**
   * 답변 영역을 지켜보다가 자리표시를 복원한다.
   * @param {() => Object<string,string>} getMap  지금 대응표를 돌려주는 함수
   * @param {string} answerSelector  어댑터의 answer 선택자
   */
  function start(getMap, answerSelector) {
    // TODO(A): MutationObserver로 answerSelector 안의 글자 노드를 찾아 AIGate.masker.unmask 적용
    // TODO(A): 복원된 부분 밑줄 표시, "원문 보기 ⇄ 가림 보기" 전환 (화면은 C와 협의)
  }

  root.AIGate.restorer = { start };
})(globalThis);
