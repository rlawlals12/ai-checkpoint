/**
 * 사이트 어댑터: ChatGPT
 * 담당: B (김지민) · 모듈 ① 수집
 *
 * 사이트마다 다른 부분(입력창·보내기 버튼·답변 위치)을 이 파일 하나에만 둔다.
 * 사이트 화면이 바뀌면 여기만 고치면 된다. (개발자 도구 F12 → 요소 검사로 실제 구조 확인)
 */
(function (root) {
  'use strict';
  root.AIGate.adapters = root.AIGate.adapters || [];
  root.AIGate.adapters.push({
    name: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    // TODO(B): 실제 사이트에서 확인한 선택자로 바꾸기
    editor: '#prompt-textarea, div.ProseMirror[contenteditable="true"]',
    sendButton: 'button[data-testid="send-button"]',
    answer: '[data-message-author-role="assistant"]',
    fileInput: 'input[type="file"]',
  });
})(globalThis);
