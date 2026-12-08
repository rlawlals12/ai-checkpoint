/**
 * 사이트 어댑터: Claude
 * 담당: B (김지민) · 모듈 ① 수집
 */
(function (root) {
  'use strict';
  root.AIGate.adapters = root.AIGate.adapters || [];
  root.AIGate.adapters.push({
    name: 'Claude',
    hosts: ['claude.ai'],
    // TODO(B): 실제 사이트에서 확인한 선택자로 바꾸기
    editor: 'div.ProseMirror[contenteditable="true"]',
    sendButton: 'button[aria-label="Send message"]',
    answer: '.font-claude-response',
    fileInput: 'input[type="file"]',
  });
})(globalThis);
