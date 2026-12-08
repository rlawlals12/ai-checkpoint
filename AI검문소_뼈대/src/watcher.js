/**
 * 모듈 ⑧ 감시 — 보호가 꺼졌는지 항상 점검 (W3)
 * 담당: W3에 정함 (화면 띠는 C의 ui.showBanner 사용)
 *
 * - 입력창·보내기 버튼을 못 찾으면 "보호 꺼짐" 경고 (입력창이 사라지면 3초 안에)
 * - (W4) AI 사이트를 읽는 확장 점검: chrome.management (선택 권한)
 */
(function (root) {
  'use strict';

  /**
   * @param {Object} adapter  지금 사이트의 어댑터
   */
  function start(adapter) {
    // TODO(W3): 1초마다 document.querySelector(adapter.editor) 확인 → 없으면 AIGate.ui.showBanner(...)
  }

  root.AIGate.watcher = { start };
})(globalThis);
